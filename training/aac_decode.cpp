// Offline English initial expansion on a fixed, pretokenized benchmark.
// Input per line: row index, initials without spaces, then prompt token IDs.
// Output: row index, branch, EOS flag, generated token IDs.
#include "llama.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <iostream>
#include <map>
#include <random>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>
using namespace std;

enum Mode { START, WORD, APOSTROPHE, PUNCT, SPACE };
struct Move { int id, mode, advance; };
struct Request { int row; string keys; vector<int> prompt; };
struct Branch {
    int mode=START, pos=0, logits=0;
    bool stopped=false;
    vector<int> generated;
    mt19937 rng;
};

// The English tokens in this SentencePiece vocabulary do not span two words.
// Keep an explicit state for punctuation and partial words split across tokens.
struct Mask {
    vector<string> pieces;
    map<pair<int,char>,vector<Move>> cache;
    explicit Mask(const llama_vocab *v) {
        for(int i=0;i<llama_vocab_n_tokens(v);++i){
            char buf[512];
            int n=llama_token_to_piece(v,i,buf,sizeof(buf),0,false);
            pieces.push_back(n>0 && i>=4362 ? string(buf,n) : "");
        }
    }
    const vector<Move>& moves(int state, char key) {
        auto [it,fresh]=cache.try_emplace({state,key});
        auto &out=it->second;
        if(!fresh) return out;
        if(!key && (state==WORD || state==PUNCT)) out.push_back({2,state,0});
        for(int id=0;id<(int)pieces.size();id++){
            auto &piece=pieces[id];
            if(piece.empty()) continue;
            int mode=state, advance=0;
            bool ok=true;
            for(unsigned char c:piece){
                if(c==' ' && (mode==START || mode==WORD || mode==PUNCT) && key && !advance)
                    mode=SPACE;
                else if((c>='A'&&c<='Z')||(c>='a'&&c<='z')||(c>='0'&&c<='9')){
                    if(mode==SPACE || mode==START){
                        if(!key || tolower(c)!=key || advance){ok=false;break;}
                        advance=1;
                    }else if(mode!=WORD && mode!=APOSTROPHE){ok=false;break;}
                    mode=WORD;
                }else if(c=='\'' && mode==WORD) mode=APOSTROPHE;
                else if(mode==WORD && string(".,!?;:-").find(c)!=string::npos) mode=PUNCT;
                else {ok=false;break;}
            }
            if(ok) out.push_back({id,mode,advance});
        }
        if(out.empty()) throw runtime_error("unreachable grammar state");
        return out;
    }
};

int sample(Branch& b, const Request& r, int branch, float *logits, Mask &mask){
    // Hugging Face repetition penalty applies once to each seen token.
    vector<int> seen=r.prompt;
    seen.insert(seen.end(),b.generated.begin(),b.generated.end());
    sort(seen.begin(),seen.end());
    seen.erase(unique(seen.begin(),seen.end()),seen.end());
    vector<float> old;
    for(int t:seen){
        old.push_back(logits[t]);
        logits[t]*=logits[t]<0?1.05f:1.f/1.05f;
    }
    int id;
    if(branch==0){
        id=max_element(logits,logits+mask.pieces.size())-logits;
    }else{
        char key=b.pos<(int)r.keys.size()?r.keys[b.pos]:0;
        auto &options=mask.moves(b.mode,key);
        auto better=[&](const Move &a,const Move &c){return logits[a.id]>logits[c.id];};
        Move choice;
        if(branch==1) choice=*min_element(options.begin(),options.end(),better);
        else{
            vector<Move> top(min<size_t>(40,options.size()));
            partial_sort_copy(options.begin(),options.end(),top.begin(),top.end(),better);
            vector<double> probs;
            double total=0;
            for(auto &m:top){
                double p=exp((logits[m.id]-logits[top[0].id])/0.9);
                probs.push_back(p); total+=p;
            }
            double sum=0;
            for(size_t i=0;i<probs.size();i++){
                sum+=probs[i];
                if(sum>=0.95*total){probs.resize(i+1);break;}
            }
            choice=top[discrete_distribution<int>(probs.begin(),probs.end())(b.rng)];
        }
        b.pos+=choice.advance; b.mode=choice.mode; id=choice.id;
    }
    for(size_t i=0;i<seen.size();i++) logits[seen[i]]=old[i];
    return id;
}

int main(int argc,char **argv){
    bool timing=argc==4 && string(argv[3])=="--timing";
    if(argc!=3 && !timing) return 2;
    int group=stoi(argv[2]);
    constexpr int branches=6, limit=64;
    if(group<1 || group>16 || (timing && group!=1)) return 2;
    llama_backend_init();
    auto mp=llama_model_default_params(); mp.n_gpu_layers=99;
    auto model=llama_model_load_from_file(argv[1],mp);
    if(!model) return 1;
    auto vocab=llama_model_get_vocab(model);
    if(llama_vocab_n_tokens(vocab)!=68096 || llama_vocab_eos(vocab)!=2) return 1;
    Mask mask(vocab);
    auto cp=llama_context_default_params();
    cp.n_seq_max=group*branches; cp.kv_unified=true;
    cp.n_ctx=group*640; cp.n_batch=2048; cp.n_ubatch=512;
    cp.n_threads=4; cp.n_threads_batch=4;
    cp.flash_attn_type=LLAMA_FLASH_ATTN_TYPE_ENABLED;
    auto ctx=llama_init_from_model(model,cp);
    if(!ctx) return 1;
    auto mem=llama_get_memory(ctx);
    auto batch=llama_batch_init(cp.n_batch,0,1);
    auto add=[&](int id,int seq,int pos,bool output){
        int i=batch.n_tokens++;
        if(i>=(int)cp.n_batch) throw runtime_error("batch overflow");
        batch.token[i]=id;batch.pos[i]=pos;batch.n_seq_id[i]=1;
        batch.seq_id[i][0]=seq;batch.logits[i]=output;
        return i;
    };
    auto decode=[&](){
        if(llama_decode(ctx,batch)!=0) throw runtime_error("decode failed");
        batch.n_tokens=0;
    };
    auto start=chrono::steady_clock::now();
    while(true){
        vector<Request> rows;
        string line;
        while((int)rows.size()<group && getline(cin,line)){
            istringstream input(line);Request r;input>>r.row>>r.keys;
            int id;while(input>>id) r.prompt.push_back(id);
            if(r.prompt.empty() || r.prompt.size()>250) return 2;
            rows.push_back(r);
        }
        if(rows.empty()) break;
        auto began=chrono::steady_clock::now();
        double first=0;
        llama_memory_clear(mem,false);
        batch.n_tokens=0; // Drop any pending token when a previous reply reached the cap.
        int prefix=0;
        while(prefix+1<(int)rows[0].prompt.size() && all_of(rows.begin(),rows.end(),[&](auto &r){
            return prefix+1<(int)r.prompt.size() && r.prompt[prefix]==rows[0].prompt[prefix];
        })) prefix++;
        if(prefix){
            for(int j=0;j<prefix;j++)add(rows[0].prompt[j],0,j,false);
            decode();
            for(int i=1;i<(int)rows.size();i++) llama_memory_seq_cp(mem,0,i*branches,0,prefix);
        }
        vector<Branch> streams(rows.size()*branches);
        for(int i=0;i<(int)rows.size();i++){
            auto &r=rows[i];
            for(int j=prefix;j<(int)r.prompt.size();j++)
                add(r.prompt[j],i*branches,j,j+1==(int)r.prompt.size());
            for(int k=0;k<branches;k++){
                auto &b=streams[i*branches+k];
                b.logits=batch.n_tokens-1;
                b.rng.seed(42+branches*r.row+k);
            }
        }
        decode();
        for(int s=0;s<(int)streams.size();s++)
            if(s%branches) llama_memory_seq_cp(mem,s-s%branches,s,0,-1);
        if(timing) streams[0].stopped=true; // Omit the unconstrained control for a single request.
        for(int step=0;step<limit;step++){
            for(int s=0;s<(int)streams.size();s++){
                auto &b=streams[s]; if(b.stopped)continue;
                auto &r=rows[s/branches];
                auto logits=llama_get_logits_ith(ctx,b.logits);
                if(!logits)throw runtime_error("missing logits");
                int id=sample(b,r,s%branches,logits,mask);
                if(id==2){
                    if(timing && s==1) first=chrono::duration<double>(chrono::steady_clock::now()-began).count();
                    b.stopped=true;
                    continue;
                }
                b.generated.push_back(id);
                b.logits=add(id,s,r.prompt.size()+step,true);
            }
            if(!batch.n_tokens || step+1==limit)break;
            decode();
        }
        for(int s=0;s<(int)streams.size();s++){
            auto &b=streams[s];
            cout<<rows[s/branches].row<<" "<<s%branches<<" "<<b.stopped;
            for(int t:b.generated)cout<<" "<<t;
            cout<<"\n";
        }
        cout.flush();
        if(timing) cerr<<"LATENCY "<<rows[0].row<<" "<<first<<" "
                       <<chrono::duration<double>(chrono::steady_clock::now()-began).count()<<"\n";
        cerr<<"Completed through row "<<rows.back().row<<" in "<<chrono::duration<double>(chrono::steady_clock::now()-start).count()<<"s\n";
    }
    llama_batch_free(batch);llama_free(ctx);llama_model_free(model);llama_backend_free();
}
