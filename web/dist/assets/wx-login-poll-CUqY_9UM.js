let t=Promise.resolve();async function r(a){const l=t;let e;t=new Promise(o=>{e=o}),await l.catch(()=>{});try{return await a()}finally{e()}}export{r};
