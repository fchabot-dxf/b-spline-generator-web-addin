// A top-down shaded heightmap of the app's own lastResult.heights (for judging relief readability; not a deliverable).
export const TOPVIEW = `(async()=>{ const m=await import('./core/state.js'); const r=m.lastResult; const h=r.heights; const n=h.length;
  let nx=r.nx||r.cols, nz=r.nz||r.rows; if(!nx||!nz){ nx=135; nz=Math.round(n/nx); }
  let lo=Infinity,hi=-Infinity; for(const v of h){ if(v<lo)lo=v; if(v>hi)hi=v; }
  const c=document.createElement('canvas'); c.width=nx; c.height=nz; const g=c.getContext('2d'); const im=g.createImageData(nx,nz);
  for(let j=0;j<nz;j++) for(let i=0;i<nx;i++){ const k=j*nx+i; const v=h[k]; const dx=(h[k+1]??v)-v, dy=(h[k+nx]??v)-v; const sh=Math.max(0,Math.min(1,0.55+(dx-dy)*25)); const t=(v-lo)/(hi-lo||1);
    const p=((nz-1-j)*nx+i)*4; const val=Math.round(255*(0.35*t+0.65*sh)); im.data[p]=val; im.data[p+1]=val; im.data[p+2]=val; im.data[p+3]=255; }
  g.putImageData(im,0,0); const c2=document.createElement('canvas'); c2.width=nx*3; c2.height=nz*3; const g2=c2.getContext('2d'); g2.imageSmoothingEnabled=false; g2.drawImage(c,0,0,nx*3,nz*3);
  return c2.toDataURL('image/png'); })()`;
