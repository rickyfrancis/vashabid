import { useFormatter } from 'next-intl'

/** Wörter's coverage figures are percent; shown with a fixed number of decimals. */
export function usePercent() {
  const format = useFormatter()
  return (percent: number, fractionDigits = 1, signed = false) =>
    format.number(percent / 100, {
      maximumFractionDigits: fractionDigits,
      minimumFractionDigits: fractionDigits,
      signDisplay: signed ? 'always' : 'auto',
      style: 'percent',
    })
}
