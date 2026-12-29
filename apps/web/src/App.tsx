import { Link, Route, Routes } from 'react-router';

export function App() {
  return (
    <main className="mx-auto max-w-6xl p-4">
      <Routes>
        <Route path="/" element={<h1>Find a PG you can trust near Manyata Tech Park</h1>} />
        <Route path="*" element={<><h1>That page isn’t here</h1><Link to="/">Go to the home page</Link></>} />
      </Routes>
    </main>
  );
}
