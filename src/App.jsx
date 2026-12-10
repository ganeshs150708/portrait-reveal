import LaptopReveal from './components/LaptopReveal/LaptopReveal'

/* Demo page. In your own site, drop <LaptopReveal /> between your existing sections. */
export default function App() {
  return (
    <main>
      <section className="demo">
        <h1>Your hero section</h1>
        <p>scroll down ↓</p>
      </section>

      <LaptopReveal src="/portrait.jpeg" fit="contain" />

      <section className="demo demo--next">
        <h1>Next section</h1>
        <p>The reveal hands over smoothly to whatever comes next.</p>
      </section>
    </main>
  )
}
