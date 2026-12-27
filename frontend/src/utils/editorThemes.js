// Monaco needs literal colors. These match the dashboard palette in DesktopDashboard.css.
const palettes = {
  'desk-dark': {
    base: 'vs-dark', text: 'fff5da', comment: '98a4c2', keyword: 'f7c64d', string: 'f0a68a',
    number: '9fc0f5', type: '7fd0c4', panel: '#1d263f', raised: '#12182a', line: '#384360', sub: '#bac2d6', accent: '#f7c64d',
  },
  'desk-light': {
    base: 'vs', text: '22221f', comment: '6b655a', keyword: 'a0331b', string: '0d655b',
    number: '3b5690', type: '6d527c', panel: '#fffdf7', raised: '#fff5da', line: '#d9ceb1', sub: '#625d53', accent: '#a0331b',
  },
}

export function defineEditorThemes(monaco) {
  for (const [name, { base, text, panel, raised, line, sub, accent, ...tokens }] of Object.entries(palettes)) {
    monaco.editor.defineTheme(name, {
      base,
      inherit: true,
      rules: [
        { token: '', foreground: text },
        ...Object.entries(tokens).map(([token, foreground]) => ({ token, foreground })),
      ],
      colors: {
        'editor.background': panel,
        'editor.foreground': '#' + text,
        'editorLineNumber.foreground': sub + '99',
        'editorLineNumber.activeForeground': accent,
        'editorCursor.foreground': accent,
        'editor.selectionBackground': accent + '40',
        'editor.inactiveSelectionBackground': accent + '26',
        'editor.lineHighlightBorder': line,
        'editorBracketHighlight.foreground1': '#' + tokens.number,
        'editorBracketHighlight.foreground2': '#' + tokens.type,
        'editorBracketHighlight.foreground3': '#' + tokens.string,
        'editorIndentGuide.background1': line,
        'editorWidget.background': raised,
        'editorWidget.border': line,
        'editorSuggestWidget.background': raised,
        'editorSuggestWidget.selectedBackground': line,
        'editorHoverWidget.background': raised,
        'editorOverviewRuler.border': line,
        'input.background': panel,
        'focusBorder': accent,
      },
    })
  }
}
