import './LanguageBook.css'
import { LANGUAGES, getLangDisplay } from '../utils/languages'

export function Mark({ language }) {
  if (!LANGUAGES.includes(language) || ['sql', 'coffeescript', 'clojure', 'd', 'fortran'].includes(language)) {
    const label = getLangDisplay(language)
    return <b>{label.length > 3 ? label.slice(0, 2) : label}</b>
  }
  return <svg><use href={'/language-marks.svg#' + language} /></svg>
}

export function Book({ language }) {
  const color = Math.max(0, LANGUAGES.indexOf(language)) % 9
  return <span className={'md-book cover-' + color} aria-hidden="true"><Mark language={language} /></span>
}
