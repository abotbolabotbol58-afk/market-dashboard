import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-xl font-bold">העמוד לא נמצא</h1>
      <Link href="/" className="btn-primary">
        חזרה לדשבורד
      </Link>
    </main>
  );
}
