import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowLeft, FiArrowRight, FiArrowDown, FiBookOpen, FiPlay } from 'react-icons/fi'
import EntryHeader from '../components/EntryHeader'
import { useAuth } from '../context/AuthContext'
import usePageMeta from '../hooks/usePageMeta'
import './HowItWorks.css'

const steps = [
  { label: 'Sign in', title: 'Start with an account', color: '#29395d',
    options: ['Email', 'Google'],
    paths: [['Sign up', 'Verify email', 'Dashboard'], ['Continue with Google', 'Choose account', 'Dashboard']],
    tips: ['New here? Select Sign up, choose a username and enter your email and password. Enter the six-digit code from your inbox. Already registered? Select Sign in instead.',
      'Choose Continue with Google and select your Google account. If prompted, pick a username before opening your dashboard.'] },
  { label: 'Room', title: 'Find your workspace', color: '#09645b',
    options: ['Create Room', 'Join Room'],
    paths: [['Name your room', 'Choose Python', 'Launch Workspace'], ['Get an invitation', 'Enter the room code', 'Join Workspace']],
    tips: ['On the dashboard, name your room and choose Python as the primary language for this example. Select Launch Workspace, then Enter Workspace.',
      'On the dashboard, choose Join Room and enter your teammate’s code. Select Join Workspace. Ask for an editor code to follow the coding exercise.'] },
  { label: 'Invite', title: 'Choose who can edit', color: '#923e29',
    options: ['Editor', 'Viewer'],
    paths: [['Editor code', 'Write together', 'Run code'], ['Viewer code', 'Follow edits', 'Chat']],
    tips: ['Share the editor code privately with a teammate. You can both type in the same file and see each other’s cursors. Working solo? Skip ahead to Code.',
      'Share the viewer code for a read-only walkthrough. Viewers can chat, but only editors can change or run code. Room owners can replace the codes in Share Workspace.'] },
  { label: 'Code', title: 'Write a little Python', color: '#443852' },
  { label: 'Run', title: 'See the result', color: '#09645b' },
]

function Practice({ factor }) {
  const [running, setRunning] = useState(false)
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  function submit(event) {
    event.preventDefault()
    const value = input
    setOutput('Number? ' + value + '\n' + Number(value) * factor)
    setRunning(false)
  }
  return <div className="guide-terminal">
    <div>
      <span>Output · Practice</span>
      <button onClick={() => {
        setInput('')
        setOutput(running ? 'Stopped' : '')
        setRunning(!running)
      }}>{running ? 'Stop' : <><FiPlay /> Run</>}</button>
    </div>
    {running ? <form onSubmit={submit}>
      <label>Number? <input autoFocus aria-label="Number" value={input}
        onChange={e => setInput(e.target.value)} inputMode="numeric" required
        pattern="[+\-]?[0-9]{1,12}" title="Enter a whole number up to 12 digits" /></label>
      <button>Send</button>
    </form> : <pre role="status">{output || 'Press Run to start.'}</pre>}
  </div>
}

export default function HowItWorks() {
  usePageMeta()
  const { user } = useAuth()
  const navigation = useRef(null)
  const [index, setIndex] = useState(0)
  const [choices, setChoices] = useState([0, 0, 0])
  const [factor, setFactor] = useState(2)
  const step = steps[index]
  const choice = choices[index]
  const last = index === steps.length - 1
  function turnPage(next) {
    setIndex(next)
    const nav = navigation.current
    if (nav.getBoundingClientRect().top < 0) nav.scrollIntoView({ block: 'start' })
    nav.querySelectorAll('button')[next].focus({ preventScroll: true })
  }

  return <div className="entry entry-with-guide guide">
    <EntryHeader><Link className="entry-guide" to="/help">Help</Link></EntryHeader>
    <main data-main-content tabIndex={-1}>
      <h1>How it works</h1>
      <p>From signing in to your first run. Try each step here without creating a room.</p>
      <nav ref={navigation} aria-label="Walkthrough steps">
        {steps.map(({ label, color }, i) =>
          <button key={label} style={{ '--ink': color }} aria-current={index === i ? 'step' : undefined}
            onClick={() => setIndex(i)}><b>0{i + 1}</b>{label}</button>)}
      </nav>
      <section style={{ '--ink': step.color }} aria-label={step.label}>
        <div className="guide-copy" aria-live="polite">
          <small><FiBookOpen /> Chapter 0{index + 1} / 05</small>
          <h2>{step.title}</h2>
          <p>{step.tips ? step.tips[choice] : last
            ? 'Select Run, type 3 in Output and press Enter or Send. You should see ' + 3 * factor + ' on the next line. Try another number, or press Stop while the program waits.'
            : 'In your own Python room, type this example into the editor. The first line asks for a number. The second multiplies it. Pick a multiplier to change the example.'}</p>
          {last && <p>In the real editor, Shift+Enter adds a line before you submit. On mobile, look for Run in the menu beside the language icon.</p>}
        </div>
        <div className="guide-book" key={index}>
          {step.paths ? <>
            <div className="guide-options">
              {step.options.map((option, i) => <button key={option} aria-pressed={choice === i}
                onClick={() => setChoices(choices.map((v, j) => j === index ? i : v))}>{option}</button>)}
            </div>
            <ol key={choice}>{step.paths[choice].map((item, i) =>
              <li key={item}>{i > 0 && <FiArrowDown aria-hidden="true" />}<span>{item}</span></li>)}</ol>
          </> : <>
            <div className="guide-source">
              <small>main.py</small>
              <pre><code>n = int(input(<em>"Number? "</em>)){'\n'}print(n * <strong>{factor}</strong>)</code></pre>
            </div>
            {last ? <Practice factor={factor} /> : <div className="guide-options">
              {[2, 3].map(n => <button key={n} aria-pressed={factor === n} onClick={() => setFactor(n)}>
                {n === 2 ? 'Double' : 'Triple'}</button>)}
            </div>}
          </>}
        </div>
        <div className="guide-actions">
          {index > 0 && <button onClick={() => turnPage(index - 1)}><FiArrowLeft /> Back</button>}
          {last ? <Link className="entry-start" to={user ? '/dashboard' : '/login'}>
            {user ? 'Open dashboard' : 'Start coding'} <FiArrowRight /></Link>
            : <button className="entry-start" onClick={() => turnPage(index + 1)}>
              Next <FiArrowRight /></button>}
        </div>
      </section>
    </main>
    <footer>
      <Link to="/">Home</Link>
      <Link to="/help">Help</Link>
      <Link to="/privacy">Privacy policy</Link>
    </footer>
  </div>
}
