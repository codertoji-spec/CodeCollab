import { useState } from 'react'
import { FiChevronDown, FiChevronUp, FiTerminal } from 'react-icons/fi'
import { SiJavascript, SiPython, SiCplusplus } from 'react-icons/si'

const samples = [
  {
    file: 'hello.js', icon: SiJavascript, color: '#f6d859',
    lines: [
      <><b>function</b> <i>greet</i>(name) {'{'}</>,
      <>  <b>return</b> <span>"Hi "</span> + name</>,
      '}',
      '',
      <><b>const</b> team = [<span>"Maya"</span>, <span>"Leo"</span>]</>,
      <>team.<i>forEach</i>(name <b>=&gt;</b> {'{'}</>,
      <>  console.<i>log</i>(<i>greet</i>(name))</>,
      '})',
    ],
  },
  {
    file: 'hello.py', icon: SiPython, color: '#6ebcff',
    lines: [
      <><b>def</b> <i>greet</i>(name):</>,
      <>    <b>return</b> <span>"Hi "</span> + name</>,
      '',
      <>team = [<span>"Maya"</span>, <span>"Leo"</span>]</>,
      '',
      <><b>for</b> name <b>in</b> team:</>,
      <>    <i>print</i>(<i>greet</i>(name))</>,
    ],
  },
  {
    file: 'hello.cpp', icon: SiCplusplus, color: '#9eacff',
    lines: [
      <><b>#include</b> <span>&lt;iostream&gt;</span></>,
      <><b>int</b> <i>main</i>() {'{'}</>,
      <>  <b>auto</b> greet = [](<b>auto</b> n) {'{'}</>,
      <>    std::cout &lt;&lt; <span>"Hi "</span></>,
      <>      &lt;&lt; n &lt;&lt; <span>"\n"</span>;</>,
      '  };',
      <>  <i>greet</i>(<span>"Maya"</span>);</>,
      <>  <i>greet</i>(<span>"Leo"</span>);</>,
      '}',
    ],
  },
]

export default function RoomPreview() {
  const [sample, setSample] = useState(samples[0])
  const [expanded, setExpanded] = useState(false)
  return (
    <section className="room-sample" aria-label="Example shared coding room">
      <div className="sample-bar">
        <div role="group" aria-label="Sample language">
          {samples.map(({ file, icon: Icon, color }, index) => (
            <button key={file} aria-pressed={file === sample.file} onClick={() => setSample(samples[index])}>
              <Icon style={{color}} />{file}
            </button>
          ))}
        </div>
        <div className="sample-team" role="group" aria-label="Example collaborators">
          <span>M</span><span>L</span>
        </div>
      </div>
      <div className="sample-code">
        {sample.lines.map((line, index) => (
          <div key={index}>
            <span aria-hidden="true">{index + 1}</span>
            <code>{line}{(index === 0 || index === sample.lines.length - 2) &&
              <span className={index === 0 ? 'sample-maya' : 'sample-leo'} aria-hidden="true">
                <small>{index === 0 ? 'Maya' : 'Leo'}</small>
              </span>}
            </code>
          </div>
        ))}
      </div>
      <button className="sample-output" aria-expanded={expanded} aria-controls="sample-result"
        onClick={() => setExpanded(!expanded)}>
        <FiTerminal /> {expanded ? 'Hide output' : 'Show output'}
        {expanded ? <FiChevronUp /> : <FiChevronDown />}
      </button>
      <pre id="sample-result" hidden={!expanded}>{'Hi Maya\nHi Leo'}</pre>
    </section>
  )
}
