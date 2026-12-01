/**
 * `database.types.ts` se versiona en un formato fijo, y regenerarlo debe dar ese mismo formato.
 *
 * Por qué existe: el 2026-12-01 la API de Supabase (que es quien genera los tipos con `--linked`) empezó a emitir
 * `NonNullable<Json>`, `ComputedFields` y `Args: Record<PropertyKey, never>`. Con eso 12 Edge Functions dejaron
 * de pasar `deno check`. `scripts/database-types-normalize.mjs` lo lleva de vuelta al formato versionado y
 * `scripts/gen-database-types.mjs` lo aplica antes de escribir.
 *
 * Invariantes:
 *   · el archivo versionado no tiene ninguna construcción del formato nuevo;
 *   · normalizar el archivo versionado no cambia nada (idempotencia);
 *   · cada construcción del formato nuevo se normaliza a la forma versionada;
 *   · lo que no se sabe normalizar se reporta, para que el script aborte en vez de escribir.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findForeignFormat, normalizeGeneratedTypes } from "../../scripts/database-types-normalize.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const committed = readFileSync(path.join(root, "supabase", "functions", "_shared", "database.types.ts"), "utf8")
    .replace(/\r\n/g, "\n");

test("el archivo versionado no tiene construcciones del formato nuevo", () => {
    assert.deepEqual(findForeignFormat(committed), []);
});

test("normalizar el archivo versionado no cambia nada", () => {
    const { text, counts } = normalizeGeneratedTypes(committed);
    assert.equal(text, committed);
    assert.deepEqual(counts, { nonNullableJson: 0, computedFields: 0, omitComputed: 0, emptyArgs: 0 });
});

test("cada construcción del formato nuevo vuelve a la forma versionada", () => {
    const fresh = [
        "export type Database = {",
        "  public: {",
        "    Tables: {",
        "      agenda: {",
        "        Row: {",
        "          weekly_hours: NonNullable<Json>",
        "        }",
        "        Insert: {",
        "          weekly_hours?: NonNullable<Json>",
        "        }",
        "        ComputedFields: never",
        "      }",
        "    }",
        "    Functions: {",
        "      set_member_lead_settings: {",
        "        Args: {",
        "          p_settings: Omit<",
        "            Database[\"public\"][\"Tables\"][\"organization_member_lead_settings\"][\"Row\"],",
        "            Database[\"public\"][\"Tables\"][\"organization_member_lead_settings\"][\"ComputedFields\"]",
        "          >",
        "        }",
        "        Returns: undefined",
        "      }",
        "      close_due_billing_periods: {",
        "        Args: Record<PropertyKey, never>",
        "        Returns: number",
        "      }",
        "      get_my_access_state: { Args: Record<PropertyKey, never>; Returns: Json }",
        "      a_function_with_a_really_long_name_that_does_not_fit: {",
        "        Args: Record<PropertyKey, never>",
        "        Returns: number",
        "      }",
        "    }",
        "  }",
        "}",
        "",
    ].join("\r\n");
    const expected = [
        "export type Database = {",
        "  public: {",
        "    Tables: {",
        "      agenda: {",
        "        Row: {",
        "          weekly_hours: Json",
        "        }",
        "        Insert: {",
        "          weekly_hours?: Json",
        "        }",
        "      }",
        "    }",
        "    Functions: {",
        "      set_member_lead_settings: {",
        "        Args: {",
        "          p_settings: Database[\"public\"][\"Tables\"][\"organization_member_lead_settings\"][\"Row\"]",
        "        }",
        "        Returns: undefined",
        "      }",
        "      close_due_billing_periods: { Args: never; Returns: number }",
        "      get_my_access_state: { Args: never; Returns: Json }",
        "      a_function_with_a_really_long_name_that_does_not_fit: {",
        "        Args: never",
        "        Returns: number",
        "      }",
        "    }",
        "  }",
        "}",
        "",
    ].join("\n");
    const { text, counts } = normalizeGeneratedTypes(fresh);
    assert.equal(text, expected);
    assert.deepEqual(counts, { nonNullableJson: 2, computedFields: 1, omitComputed: 1, emptyArgs: 3 });
    assert.deepEqual(findForeignFormat(text), []);
});

test("lo que no se sabe normalizar se reporta, para abortar antes de escribir", () => {
    const unknown = "      odd: {\n        Row: { value: NonNullable<string> }\n        ComputedFields: \"total\"\n      }\n";
    const { text } = normalizeGeneratedTypes(unknown);
    assert.deepEqual(findForeignFormat(text), ["NonNullable<", "ComputedFields"]);
});
