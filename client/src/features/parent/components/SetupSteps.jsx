// Setup timeline
import { Check, TriangleAlert } from 'lucide-react'
import { getStepStates } from '../services/connectionSetup'
import './ConnectedAccounts.css'

const stateText = {
  complete: 'done',
  current: 'current step',
  upcoming: 'not started',
  problem: 'needs attention',
}

// Google access lost: the first step turns red
function showProblem(step, index) {
  if (index === 0) return { ...step, state: 'problem' }
  return step.state === 'current' ? { ...step, state: 'upcoming' } : step
}

function StepMark({ state, number }) {
  if (state === 'complete') return <Check size={18} strokeWidth={3} />
  if (state === 'problem') return <TriangleAlert size={17} strokeWidth={2.4} />
  return number
}

export function SetupSteps({
  labels,
  currentIndex,
  label,
  details = [],
  hasProblem = false,
}) {
  const states = getStepStates(labels, currentIndex)
  const steps = hasProblem ? states.map(showProblem) : states
  return (
    <ol className="setup-steps-track" aria-label={label}>
      {steps.map((step, index) => (
        <li
          key={step.label}
          className={`is-${step.state}`}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <i aria-hidden="true">
            <StepMark state={step.state} number={index + 1} />
          </i>
          <span>
            {step.label}
            <span className="visually-hidden">, {stateText[step.state]}</span>
          </span>
          {details[index] && <small>{details[index]}</small>}
        </li>
      ))}
    </ol>
  )
}
