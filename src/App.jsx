import Game from './Game'

function App() {
  return (
    <div style={{ 
      display: 'flex', 
      justifyContent: 'center', 
      alignItems: 'flex-start', 
      minHeight: '100vh',
      margin: 0,
      padding: 10,
      boxSizing: 'border-box',
      backgroundColor: '#fafafa'
    }}>
      <Game />
    </div>
  )
}

export default App