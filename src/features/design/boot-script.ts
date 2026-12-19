import { themeBarColour, type DesignPreferences, themeCookie, modeCookie, textSizeCookie } from './preferences'
import { themes, themeModes } from './themes'

/**
 * The small script in `<head>` that runs before first paint. The server already set `data-theme`, and `data-mode` to a
 * guess; this resolves "System" to what the device wants, keeps following the device, colours the browser bar and
 * writes the account's choice into the cookies when the cookies say something else (a browser that just signed in).
 * Written as a string because it is inlined, not bundled.
 */
export function themeBootScript(preferences: DesignPreferences, { syncCookies }: { syncCookies: boolean }): string {
  const bars: Record<string, Record<string, string>> = {}
  for (const theme of themes) {
    bars[theme] = {}
    for (const mode of themeModes) bars[theme][mode] = themeBarColour(theme, mode)
  }
  return `(function(){var d=document.documentElement,bars=${JSON.stringify(bars)},p=${JSON.stringify(preferences.mode)},t=${JSON.stringify(preferences.theme)},mq=matchMedia('(prefers-color-scheme: dark)');
function apply(){var m=p==='system'?(mq.matches?'dark':'light'):p;d.setAttribute('data-mode',m);var meta=document.querySelector('meta[name=theme-color]');if(meta)meta.setAttribute('content',bars[t][m]);}
apply();if(p==='system'&&mq.addEventListener)mq.addEventListener('change',apply);
${
    syncCookies
      ? `var c=${JSON.stringify({ [themeCookie]: preferences.theme, [modeCookie]: preferences.mode, [textSizeCookie]: preferences.textSize })};
for(var k in c){if(('; '+document.cookie+';').indexOf('; '+k+'='+c[k]+';')<0)document.cookie=k+'='+c[k]+';path=/;max-age=31536000;samesite=lax'+(location.protocol==='https:'?';secure':'');}
`
      : ''
  }})();`
}
