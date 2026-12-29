import React from 'react'
import { createRoot } from 'react-dom/client'
import { createAgent, registerTools } from '@ui-sdk/react/agent'
import '@oncesaid/ui/components.css'
import '@oncesaid/filter-bar/styles.css'
import './app.css'
import { App } from './App.jsx'

const agent = createAgent()
if (document.modelContext) registerTools(agent, { allow: step => !step.confirm })
if (new URLSearchParams(location.search).has('test')) window.__clawAgent = agent

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
