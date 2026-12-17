// Workery knihoven se nasazují jako samostatné soubory vedle stránky (GPL parser zůstává oddělený).
// Parser DWG (lepidlo Emscripten/embind) generuje funkce přes `new Function`, což zakazuje CSP webu
// (není povoleno 'unsafe-eval'). Obě místa nahrazujeme ekvivalentními uzávěry.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

mkdirSync('public/workers', { recursive: true })
const files = [
  'node_modules/@mlightcad/libredwg-converter/dist/libredwg-web.wasm',
  'node_modules/@mlightcad/cad-simple-viewer/dist/mtext-renderer-worker.js',
]
for (const f of files) copyFileSync(f, 'public/workers/' + f.split('/').pop())

function between(code, start, end, replacement) {
  const a = code.indexOf(start)
  const b = code.indexOf(end, a)
  if (a < 0 || b < 0) throw new Error(`Úprava workeru: vzor nenalezen (${start}) – zkontrolujte verzi libredwg-converter`)
  return code.slice(0, a) + replacement + code.slice(b)
}

let parser = readFileSync('node_modules/@mlightcad/libredwg-converter/dist/libredwg-parser-worker.js', 'utf8')

// 1) craftInvokerFunction bez new Function
parser = between(parser, 'function ta(e,a,o,d){', 'function ea(e,a,o,d,u,E){',
  'function ta(e,a,o,d){var u=Xn(e),E=e.length-2;return function(...b){var I=b[2],fn=b[3],run=b[4],ret=b[5],' +
  'conv=b.slice(7,7+E),dtors=b.slice(7+E);return function(...args){for(var ds=u?[]:null,w=[],i=0;i<E;++i)' +
  'w.push(conv[i](ds,args[i]));var rv=I(fn,...w);if(u)run(ds);else for(var k=0,i=2;i<e.length;++i)' +
  'e[i].destructorFunction!==null&&dtors[k++](w[i-2]);if(o)return ret(rv)}}}')

// 2) emval method caller bez new Function
parser = between(parser, 'var I={toValue:ft.toValue},D=p.map(', ',b=`methodCaller<',
  'var M=function(handle,methodName,destructorsRef,args){var v=p.map((f,i)=>f(args+i*d)),r;switch(o){' +
  'case 0:r=ft.toValue(handle)(...v);break;case 2:r=new(ft.toValue(handle))(...v);break;' +
  'case 3:r=v[v.length-1];break;case 1:r=ft.toValue(handle)[In(methodName)](...v);break}' +
  'if(!u.isVoid)return ya(A,destructorsRef,r)}')

if (parser.includes('new Function(')) throw new Error('Úprava workeru: zůstalo new Function')
writeFileSync('public/workers/libredwg-parser-worker.js', parser)
console.log('workers copied, DWG parser patched (bez eval)')
