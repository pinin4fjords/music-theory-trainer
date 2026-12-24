import { describe } from "vitest";
import { testTells } from "./choice-tells.js";

describe("a choice that gives itself away", () => testTells("extracts from Grade 4"));
