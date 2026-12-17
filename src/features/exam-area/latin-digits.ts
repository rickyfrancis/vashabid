/** What somebody typed with Bangla digits (০ to ৯), with the digits a number is read from. */
export const latinDigits = (text: string): string => text.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - '০'.charCodeAt(0)))
