/**
 * The choices of the study pages kept on the device (#195), and the scripts that put them on the page before its first
 * paint. No React here: the server pages write the scripts, `view.ts` reads and changes the choices in the browser.
 */
export type DeviceChoice<Value extends string> = {
  /** The data attribute on `<html>` that the style sheet reads. */
  attribute: string
  storageKey: string
  /** The first is the default. */
  values: readonly [Value, ...Value[]]
}

export const viewChoice = { attribute: 'studyView', storageKey: 'study-view', values: ['points', 'full'] } as const satisfies DeviceChoice<string>
export const languageChoice = { attribute: 'studyLanguage', storageKey: 'study-language', values: ['en', 'de'] } as const satisfies DeviceChoice<string>

/** It names only the values that are not the default. */
const bootScript = ({ attribute, storageKey, values }: DeviceChoice<string>) =>
  `try{var v=localStorage.getItem('${storageKey}');if(${JSON.stringify(values.slice(1))}.indexOf(v)>=0)document.documentElement.dataset.${attribute}=v}catch(e){}`

export const studyViewBootScript = bootScript(viewChoice)
export const studyLanguageBootScript = bootScript(languageChoice)
