import type { Metadata } from "next";
import { Task } from "../task";

export const metadata: Metadata = { title: "Einrichtung" };

export default function SetupPage() {
  return <Task />;
}
