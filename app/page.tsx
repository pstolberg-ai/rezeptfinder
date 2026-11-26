import Chat from "@/components/Chat";

export default function Home() {
  return (
    <main className="page">
      <header className="header">
        <h1>Rezeptfinder</h1>
        <p>Sag mir, was du zu Hause hast, und ich such dir ein Rezept aus.</p>
      </header>
      <Chat />
    </main>
  );
}
