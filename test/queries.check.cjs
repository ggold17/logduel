// Checks every query against the official API schema: node test/queries.check.cjs <schema.json> <graphql dir>
const fs=require('fs'),g=require(process.argv[3]);let s=JSON.parse(fs.readFileSync(process.argv[2]));s=s.data||s;
const schema=g.buildClientSchema(s);const src=fs.readFileSync(__dirname+'/../src/api.js','utf8');
global.location={hostname:'x',protocol:'https:',origin:'https://x',pathname:'/'};global.document={querySelector:()=>null};global.window={};window.self=window.top=1;
const Q=eval(src.replace('const Api =','globalThis.Api =')+';Api.Q');
for(const[k,q]of Object.entries(Q)){const e=g.validate(schema,g.parse(q));console.log(k,e.length?e.map(x=>x.message):'ok');}
