import { Outfit, Unbounded } from "next/font/google";

const display = Unbounded({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const text = Outfit({ subsets: ["latin"], variable: "--font-lab", display: "swap" });

export const fonts = `${display.variable} ${text.variable}`;
