import { Button } from "@nextui-org/button";
import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <div>
        <h1 className="text-6xl font-bold">Hello World</h1>

        <Button href="/cam" as={Link} color="primary" variant="shadow">
          Get to Cam
        </Button>
      </div>
    </main>
  );
}
