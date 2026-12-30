// The first four spaces retain their surface environments for future use.
// One switch controls the button, keyboard command, links and help copy.
export const SHOW_SURFACES=false;
export const SHOW_HOLONOMY=false;
export const supportsSurface=entry=>SHOW_SURFACES && Boolean(entry.surface && entry.environment.background);

export function readRoute(hash,registry) {
  const [id,layer,flag]=hash.replace(/^#/,'').split('/');
  const active=Object.hasOwn(registry,id) ? id : 'hyperbolic';
  return {active,volume:layer!=='surface' || !supportsSurface(registry[active]),repeating:flag!=='single'};
}
export function writeRoute(active,volume,repeating,tiling) {
  return '#'+active+(volume ? '/tiling' : '/surface')+(repeating?'/repeat':'/single')+
    (active==='spherical' && tiling ? '/'+tiling : '');
}
