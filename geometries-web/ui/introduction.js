// Dismissing the guide is independent of the selected geometry and points.
// Storage can be unavailable in private windows and embedded previews.
const key='geometries.introduction.v1';

export function bindIntroduction(dialog,opener,storage,{onOpen,onClose}) {
  function show() {
    if(dialog.open) return;
    onOpen();
    dialog.showModal();
    dialog.querySelector('.intro-scroll').scrollTop=0;
  }
  opener.onclick=show;
  dialog.onclose=()=>{
    try { storage?.setItem(key,'seen'); } catch { /* Show again on a fresh page. */ }
    onClose(dialog.returnValue==='help');
    dialog.returnValue='';
  };
  let seen=false;
  try { seen=storage?.getItem(key)==='seen'; } catch { /* First visit. */ }
  if(!seen) show();
}
