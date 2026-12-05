import type { Metadata } from "next";
import { FridgeLink } from "./FridgeLink";

export const metadata: Metadata = { title: "Fridge tablet · Veedu" };

export default function FridgePage() {
  return <FridgeLink />;
}
