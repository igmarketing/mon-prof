import type { Metadata } from "next";
import { PrototypeClient } from "./prototype-client";

export const metadata: Metadata = {
  title: "Prototype · Mon Prof",
};

export default function PrototypePage() {
  return <PrototypeClient />;
}
