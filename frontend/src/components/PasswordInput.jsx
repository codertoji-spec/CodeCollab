import { useState } from 'react'

export default function PasswordInput(props) {
  const [visible, setVisible] = useState(false)
  return <div className="password-field">
    <button type="button" aria-controls={props.id} aria-label={visible ? 'Hide password' : 'Show password'}
      aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>
    <input {...props} type={visible ? 'text' : 'password'} />
  </div>
}
