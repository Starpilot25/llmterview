import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page narrow" style={{ paddingTop: "14vh" }}>
      <div className="card stack" style={{ alignItems: "flex-start" }}>
        <h1>Page not found</h1>
        <p className="muted">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
        <Link className="btn btn-filled" href="/">Go to LLMterview</Link>
      </div>
    </main>
  );
}
