/* Persistent microphone and neural speech segmentation. */
(function(root){
  "use strict";
  function wavBlob(samples){
    const b=new ArrayBuffer(44+samples.length*2),v=new DataView(b);
    const str=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
    str(0,"RIFF");v.setUint32(4,b.byteLength-8,true);str(8,"WAVE");str(12,"fmt ");
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
    v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
    str(36,"data");v.setUint32(40,samples.length*2,true);
    for(let i=0;i<samples.length;i++){const n=Math.max(-1,Math.min(1,samples[i]||0));v.setInt16(44+i*2,n<0?n*32768:n*32767,true);}
    return new Blob([b],{type:"audio/wav"});
  }
  class SpeechEngine{
    constructor(o){Object.assign(this,o);this.active=false;this.closed=false;this.instance=null;this.stream=null;this.tail=Promise.resolve();this.revision=0;this.clear();}
    clear(){this.frames=[];this.count=0;this.speaking=false;this.onLevel(0);}
    queue(fn){const task=this.tail.then(fn);this.tail=task.catch(()=>{});return task;}
    resume(){
      if(this.active)return Promise.resolve();
      const rev=++this.revision;
      return this.queue(async()=>{
        if(this.closed||rev!==this.revision)return;
        if(!this.instance){
          const stream=await this.getStream();
          if(this.closed){stream?.getTracks().forEach(t=>t.stop());return;}
          if(!stream?.active)throw Error("No active microphone stream");
          this.stream=stream;
          const instance=await this.create({
            model:"v5",startOnLoad:false,positiveSpeechThreshold:.45,negativeSpeechThreshold:.25,
            redemptionMs:1100,preSpeechPadMs:800,minSpeechMs:250,submitUserSpeechOnPause:false,
            baseAssetPath:"https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.29/dist/",
            onnxWASMBasePath:"https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/",
            getStream:async()=>stream,pauseStream:async()=>{},resumeStream:async()=>stream,
            onSpeechStart:()=>{},
            onSpeechRealStart:()=>{if(this.active){this.speaking=true;this.onState("hearing");}},
            onFrameProcessed:(p,f)=>{
              if(!this.active)return;
              this.frames.push(new Float32Array(f));this.count+=f.length;
              if(this.speaking){
                const level=Math.sqrt(f.reduce((s,n)=>s+n*n,0)/f.length);
                this.onLevel(p.isSpeech>.35?Math.min(1,level*12):0);
                if(this.count>=16000*22){const audio=new Float32Array(this.count);let pos=0;for(const x of this.frames){audio.set(x,pos);pos+=x.length;}this.accept(audio);}
              }else{while(this.count>16000&&this.frames.length>1)this.count-=this.frames.shift().length;}
            },
            onVADMisfire:()=>{if(this.active){this.clear();this.onState("listening");}},
            onSpeechEnd:audio=>this.accept(audio)
          });
          if(this.closed){try{await instance.destroy();}catch{}return;}
          this.instance=instance;
        }
        if(this.closed||rev!==this.revision)return;
        this.clear();this.stream.getAudioTracks().forEach(t=>t.enabled=true);this.active=true;
        try{await this.instance.start();}catch(e){this.active=false;throw e;}
        if(!this.closed&&rev===this.revision)this.onState("listening");
      });
    }
    accept(audio){
      if(!this.active||this.closed||!audio||audio.length<4000)return;
      this.active=false;this.clear();this.stream?.getAudioTracks().forEach(t=>t.enabled=false);
      const blob=wavBlob(audio);
      void this.queue(async()=>{if(this.instance)await this.instance.pause();}).catch(this.onError);
      this.onTurn(blob);
    }
    suspend(){
      ++this.revision;this.active=false;this.clear();this.stream?.getAudioTracks().forEach(t=>t.enabled=false);
      return this.queue(async()=>{if(this.instance)await this.instance.pause();});
    }
    close(){
      this.closed=true;++this.revision;this.active=false;this.clear();this.stream?.getTracks().forEach(t=>t.stop());
      return this.queue(async()=>{if(this.instance){await this.instance.destroy();this.instance=null;}});
    }
  }
  root.JarvisSpeech={SpeechEngine,wavBlob};
  if(typeof module!=="undefined")module.exports=root.JarvisSpeech;
})(typeof window!=="undefined"?window:globalThis);
