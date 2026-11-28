import { tool } from "ai";
import { z } from "zod";
import type { RecentMessage } from "@/lib/ai/multi/prompts/block-agent";
import { runWithLimit } from "@/lib/ai/multi/pool";
import { ABORTED_MESSAGE, runBlockAgent, type BlockAgentContext, type BlockAgentRun } from "@/lib/ai/multi/run-block-agent";
import { checkProposable } from "@/lib/bmc/proposals";
import { createProposal } from "@/lib/db/proposals";
import { toProposalView } from "@/lib/proposals/view";
import { BLOCK_KEYS, type BlockKey } from "@/lib/schemas/bmc";
import type { ChatUIMessage } from "@/lib/schemas/chat";
import {
  BlockAgentResult,
  ConsultBlockAgentsInput,
  type BlockAgentTask,
  type ConsultBlockAgentsOutput,
} from "@/lib/schemas/multi";
import { ProposeBlockChangeInput, type ProposalSource } from "@/lib/schemas/proposal";

export type ConsultBlockAgentsContext = Omit<BlockAgentContext, "abortSignal"> & {
  variantId: string;
  /** Wersja wariantu z początku tury (baseVersion propozycji, jak w `propose_block_change`). */
  version: number;
  maxPending: number;
  maxParallel: number;
  abortSignal?: AbortSignal;
};

/** Ostatnie wiadomości czatu jako zwykły tekst (części tekstowe); wiadomości bez tekstu są pomijane. */
export function buildRecentMessages(messages: readonly ChatUIMessage[]): RecentMessage[] {
  const recent: RecentMessage[] = [];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const text = message.parts
      .map((part) => (part.type === "text" ? part.text : ""))
      .filter((chunk) => chunk.length > 0)
      .join("\n");
    if (text.length > 0) recent.push({ role: message.role, text });
  }
  return recent;
}

function emptyResult(blockKey: BlockKey, reason: string): BlockAgentResult {
  return { blockKey, propozycje: [], odrzucone: [reason], pytanie: null };
}

/**
 * Wykonanie narzędzia `consult_block_agents` (kod, nie model): agenci blokowi równolegle (limit współbieżności),
 * potem zapis propozycji sekwencyjnie w kolejności `BLOCK_KEYS`. Narzędzie tylko PROPONUJE: tworzy `Proposal` (PENDING),
 * stan BMC się nie zmienia. Awaria agenta trafia do `odrzucone` tego bloku i nie przerywa pozostałych.
 */
export async function consultBlockAgents(
  ctx: ConsultBlockAgentsContext,
  input: ConsultBlockAgentsInput,
): Promise<ConsultBlockAgentsOutput> {
  const parsedInput = ConsultBlockAgentsInput.safeParse(input);
  if (!parsedInput.success) {
    throw new Error(`Niepoprawne zadania agentów: ${z.prettifyError(parsedInput.error)}`);
  }
  const tasks = parsedInput.data.zadania;

  const runs = await runWithLimit<BlockAgentTask, BlockAgentRun>(tasks, ctx.maxParallel, async (task) => {
    // Po przerwaniu nowe wywołania nie startują.
    if (ctx.abortSignal?.aborted) {
      return { ok: false, code: "ABORTED", message: ABORTED_MESSAGE };
    }
    try {
      return await runBlockAgent(ctx, task);
    } catch (error) {
      console.error("[multi] Nieoczekiwany błąd agenta bloku:", error instanceof Error ? error.message : "nieznany błąd");
      return { ok: false, code: "PROVIDER", message: "Agent bloku nie odpowiedział." };
    }
  });

  const runByBlock = new Map<BlockKey, BlockAgentRun>(tasks.map((task, index) => [task.blockKey, runs[index]]));

  // Zapis w kolejności BLOCK_KEYS po zakończeniu wszystkich wywołań modeli: deterministyczna kolejność i brak wyścigu o maxPending.
  const wyniki: BlockAgentResult[] = [];
  for (const blockKey of BLOCK_KEYS) {
    const run = runByBlock.get(blockKey);
    if (!run) continue;
    // Odpowiedź przerwanej tury nie jest zapisywana, więc propozycje nie miałyby karty w czacie: po przerwaniu nie zapisujemy
    // żadnych (także od agentów ukończonych przed przerwaniem), a każdy blok dostaje „Przerwano.”.
    if (ctx.abortSignal?.aborted) {
      wyniki.push(emptyResult(blockKey, ABORTED_MESSAGE));
      continue;
    }
    if (!run.ok) {
      wyniki.push(emptyResult(blockKey, run.message));
      continue;
    }
    wyniki.push(await saveBlockProposals(ctx, blockKey, run.output));
  }
  return { wyniki };
}

async function saveBlockProposals(
  ctx: ConsultBlockAgentsContext,
  blockKey: BlockKey,
  output: Extract<BlockAgentRun, { ok: true }>["output"],
): Promise<BlockAgentResult> {
  const propozycje: BlockAgentResult["propozycje"] = [];
  const odrzucone: string[] = [];

  for (const [index, raw] of output.propozycje.entries()) {
    if (index >= ctx.limits.maxProposalsPerAgent) {
      odrzucone.push("Przekroczono limit propozycji jednego agenta.");
      continue;
    }
    // Agent odpowiada tylko za swój blok: obca propozycja jest odrzucana (bez przepisywania bloku).
    if (raw.blockKey !== blockKey) {
      odrzucone.push("Propozycja dotyczy innego bloku niż przydzielony agentowi.");
      continue;
    }
    const parsed = ProposeBlockChangeInput.safeParse(raw);
    if (!parsed.success) {
      odrzucone.push(`Niepoprawna propozycja: ${z.prettifyError(parsed.error)}`);
      continue;
    }
    const change = parsed.data;
    if (change.sourceKind === "attachment" || (change.sourceAttachmentId !== null && change.sourceAttachmentId !== undefined)) {
      odrzucone.push("Załączniki nie są dostępne w trybie multi.");
      continue;
    }
    const check = checkProposable(ctx.state, change);
    if (!check.ok) {
      odrzucone.push(check.reason);
      continue;
    }
    const source: ProposalSource | undefined = change.sourceKind === "model_knowledge" ? { kind: "MODEL_KNOWLEDGE" } : undefined;

    try {
      const created = await createProposal(
        {
          projectId: ctx.projectId,
          variantId: ctx.variantId,
          createdById: ctx.userId,
          baseVersion: ctx.version,
          change,
          ...(source ? { source } : {}),
        },
        ctx.maxPending,
      );
      if (created.ok) {
        propozycje.push(toProposalView(created.proposal));
        continue;
      }
      switch (created.error) {
        case "LIMIT":
          odrzucone.push(`Czeka już ${ctx.maxPending} propozycji. Użytkownik musi je najpierw rozpatrzyć.`);
          break;
        case "DUPLICATE_PENDING":
          odrzucone.push("Taka propozycja już czeka na decyzję użytkownika.");
          break;
        case "NOT_FOUND":
        case "ATTACHMENT_NOT_FOUND":
          odrzucone.push("Nie udało się zapisać propozycji.");
          break;
      }
    } catch (error) {
      console.error("[multi] Nie udało się zapisać propozycji:", error instanceof Error ? error.message : "nieznany błąd");
      odrzucone.push("Nie udało się zapisać propozycji.");
    }
  }

  return { blockKey, propozycje, odrzucone, pytanie: output.pytanie ?? null };
}

/** Narzędzie dla orkiestratora (rejestrowane w kroku 11-3). `abortSignal` z wywołania narzędzia ma pierwszeństwo przed tym z kontekstu. */
export function createConsultBlockAgentsTool(ctx: ConsultBlockAgentsContext) {
  return tool({
    description:
      "Skonsultuj agentów blokowych: dla każdego wskazanego bloku BMC agent zaproponuje zmiany wpisów (zapisane do zatwierdzenia przez użytkownika) albo zgłosi pytanie. Podaj od 1 do 9 zadań, każdy blok najwyżej raz, z krótkim briefem (fakty z rozmowy o tym bloku). Wywołuj najwyżej raz na turę.",
    inputSchema: ConsultBlockAgentsInput,
    execute: (input, options) => consultBlockAgents({ ...ctx, abortSignal: options.abortSignal ?? ctx.abortSignal }, input),
  });
}
