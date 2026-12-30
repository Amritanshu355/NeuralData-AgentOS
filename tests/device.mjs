import assert from "node:assert/strict";
import {askDevice, generate,readStatus,stopGeneration} from "../app/device.ts";
Object.defineProperty(globalThis,'isSecureContext',{value:true});
globalThis.location={protocol:'https:'};
const instances=[];
globalThis.Worker=class {
 constructor(url){assert.equal(url,"/ai/worker.js");instances.push(this)}
 postMessage(m){this.msg=m}
 terminate(){this.dead=true}
 emit(data){this.onmessage({data})}
};
const run=askDevice('smol','Explain testing',Array(8).fill({role:"user",content:"x".repeat(600)}),{name:"QA",instruction:"Be brief."});
const worker=instances[0];
assert.equal(worker.msg.messages.length,6);
assert.match(worker.msg.messages[0].content,/Be brief/);
assert.equal(worker.msg.messages[1].content.length,500);
worker.emit({type:"text",text:"Hello",count:1});
assert.equal(readStatus().text,"Hello");
await assert.rejects(generate('qwen',[],'New'),/busy/);
worker.emit({type:"done",text:"Hello there",count:2});
assert.equal((await run).text,"Hello there");
const again=generate('smol',[],'QA');
assert.equal(instances.length,1);
stopGeneration();
await assert.rejects(again,/stopped/);
assert.equal(worker.dead,true);
const next=generate('qwen',[],'QA');
instances.at(-1).emit({type:'error',reason:'Test error'});
await assert.rejects(next,/Test error/);
assert.equal(readStatus().running,false);
console.log('PASS - context limits, role instructions, streaming, concurrency guard, worker reuse, stop and failure handling');
