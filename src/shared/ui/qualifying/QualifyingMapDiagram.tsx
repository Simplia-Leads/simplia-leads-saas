import { useState } from "react";
import type { QualifyingEditorQuestion, QualifyingEditorNumbering } from "./QualifyingTreeEditor";

type DiagramNode = { id: string; x: number; y: number; title: string; detail: string; kind: "question" | "qualify" | "handoff" | "disqualify" | "missing" };
type DiagramEdge = { id: string; from: string; to: string; label: string };

const WIDTH = 232;
const HEIGHT = 72;
const STEP_X = 330;
const STEP_Y = 116;
const SHORT = 32;

const outcome = (value?: string | null): Pick<DiagramNode, "title" | "kind"> => {
    if (value === "qualify") return { title: "Puede agendar", kind: "qualify" };
    if (value === "disqualify") return { title: "No aplica", kind: "disqualify" };
    return { title: "Avisar al equipo", kind: "handoff" };
};

const shorten = (value: string, max = SHORT) => value.length > max ? `${value.slice(0, max - 1)}…` : value;

const buildDiagram = (questions: QualifyingEditorQuestion[], numbering?: Record<string, QualifyingEditorNumbering>) => {
    const byKey = new Map(questions.map((question) => [question.nodeKey, question]));
    const root = questions.find((question) => question.isRoot);
    const nodes: DiagramNode[] = [];
    const edges: DiagramEdge[] = [];
    const placed = new Map<string, DiagramNode>();
    const visiting = new Set<string>();
    let row = 0;
    let maxDepth = 0;

    const place = (question: QualifyingEditorQuestion, depth: number): DiagramNode => {
        const prior = placed.get(question.nodeKey);
        if (prior) return prior;
        const node: DiagramNode = {
            id: question.nodeKey, x: 28 + depth * STEP_X, y: 0,
            title: `P${numbering?.[question.nodeKey]?.number ?? questions.indexOf(question) + 1}`,
            detail: question.question || "Pregunta sin texto", kind: "question",
        };
        placed.set(node.id, node);
        nodes.push(node);
        visiting.add(node.id);
        maxDepth = Math.max(maxDepth, depth);
        const branches = question.answerKind === "free_text"
            ? [{ label: "Cuando responde", next: question.nextQuestionKey, result: question.completionOutcome }]
            : question.options.map((option) => ({ label: option.label || "Opción sin texto", next: option.nextQuestionKey, result: option.outcome }));
        if (!question.isRequired) branches.push({ label: "Sin respuesta", next: question.fallbackQuestionKey, result: question.fallbackOutcome });
        const childRows: number[] = [];
        for (const [index, branch] of branches.entries()) {
            const id = `${question.nodeKey}:${index}`;
            const target = branch.next ? byKey.get(branch.next) : undefined;
            if (target && !visiting.has(target.nodeKey)) {
                const child = place(target, depth + 1);
                childRows.push(child.y);
                edges.push({ id, from: node.id, to: child.id, label: branch.label });
            } else {
                const end = target ? { title: "Revisar ciclo", kind: "missing" as const } : outcome(branch.result);
                const leaf: DiagramNode = {
                    id, x: 28 + (depth + 1) * STEP_X, y: 24 + row++ * STEP_Y,
                    title: end.title, detail: target ? "Esta flecha regresa a una pregunta anterior" : "Fin de esta ruta", kind: end.kind,
                };
                nodes.push(leaf);
                childRows.push(leaf.y);
                edges.push({ id, from: node.id, to: leaf.id, label: branch.label });
                maxDepth = Math.max(maxDepth, depth + 1);
            }
        }
        node.y = childRows.length ? (Math.min(...childRows) + Math.max(...childRows)) / 2 : 24 + row++ * STEP_Y;
        visiting.delete(node.id);
        return node;
    };
    if (root) place(root, 0);
    return { nodes, edges, width: 56 + maxDepth * STEP_X + WIDTH, height: Math.max(140, 48 + row * STEP_Y), root };
};

const nodeColors: Record<DiagramNode["kind"], { fill: string; stroke: string }> = {
    question: { fill: "#F8F5FF", stroke: "#773AFB" },
    qualify: { fill: "#ECFDF5", stroke: "#059669" },
    handoff: { fill: "#FFF7ED", stroke: "#EA580C" },
    disqualify: { fill: "#F5F5F8", stroke: "#64748B" },
    missing: { fill: "#FEF2F2", stroke: "#DC2626" },
};

export const QualifyingMapDiagram = ({ questions, numbering }: {
    questions: QualifyingEditorQuestion[];
    numbering?: Record<string, QualifyingEditorNumbering>;
}) => {
    const [selected, setSelected] = useState<string | null>(null);
    const graph = buildDiagram(questions, numbering);
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    const selectedQuestion = questions.find((question) => question.nodeKey === selected);
    if (!graph.root) return <p>Marca una pregunta como inicio para ver el mapa.</p>;
    return <div className="space-y-3">
        <div className="flex flex-wrap gap-3 text-xs text-[#5F6F8C]" aria-label="Leyenda del mapa">
            <span>🟣 Pregunta</span><span>🟢 Puede agendar</span><span>🟠 Avisar al equipo</span><span>⚪ No aplica</span>
        </div>
        <div className="max-h-[650px] overflow-auto rounded-lg border border-[#DFDDED] bg-white p-2">
            <svg width={graph.width} height={graph.height} viewBox={`0 0 ${graph.width} ${graph.height}`}
                role="img" aria-label="Mapa de preguntas con flechas desde la primera pregunta hasta cada resultado">
                <defs><marker id="qualifying-map-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#94A3B8" /></marker></defs>
                {graph.edges.map((edge) => {
                    const from = byId.get(edge.from);
                    const to = byId.get(edge.to);
                    if (!from || !to) return null;
                    const x1 = from.x + WIDTH;
                    const y1 = from.y + HEIGHT / 2;
                    const x2 = to.x;
                    const y2 = to.y + HEIGHT / 2;
                    const mid = (x1 + x2) / 2;
                    return <g key={edge.id}>
                        <path d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2 - 9} ${y2}`}
                            fill="none" stroke="#94A3B8" strokeWidth="2" markerEnd="url(#qualifying-map-arrow)" />
                        <rect x={mid - 48} y={(y1 + y2) / 2 - 12} width="96" height="22" rx="7" fill="white" stroke="#E2E8F0" />
                        <text x={mid} y={(y1 + y2) / 2 + 3} textAnchor="middle" fontSize="11" fill="#475569">{shorten(edge.label, 14)}</text>
                        <title>Si responde: {edge.label}</title>
                    </g>;
                })}
                {graph.nodes.map((node) => <g key={node.id} role={node.kind === "question" ? "button" : undefined}
                    tabIndex={node.kind === "question" ? 0 : undefined}
                    onClick={() => node.kind === "question" && setSelected(node.id)}
                    onKeyDown={(event) => { if (node.kind === "question" && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setSelected(node.id); } }}
                    className={node.kind === "question" ? "cursor-pointer" : ""}>
                    <rect x={node.x} y={node.y} width={WIDTH} height={HEIGHT} rx="13"
                        fill={nodeColors[node.kind].fill} stroke={nodeColors[node.kind].stroke} strokeWidth={selected === node.id ? 3 : 1.5} />
                    <text x={node.x + 14} y={node.y + 25} fontSize="13" fontWeight="700" fill="#071D4F">{node.title}</text>
                    <text x={node.x + 14} y={node.y + 48} fontSize="12" fill="#475569">{shorten(node.detail)}</text>
                    <title>{node.title}: {node.detail}</title>
                </g>)}
            </svg>
        </div>
        {selectedQuestion && <div className="rounded-lg border border-[#DFDDED] bg-white p-3 text-sm text-[#071D4F]">
            <strong>P{numbering?.[selectedQuestion.nodeKey]?.number ?? questions.indexOf(selectedQuestion) + 1}: {selectedQuestion.question}</strong>
            <p className="mt-1 text-[#5F6F8C]">{selectedQuestion.answerKind === "free_text" ? "Respuesta libre" : selectedQuestion.options.map((option) => option.label).join(" · ")}</p>
            <p className="mt-1 text-xs text-[#5F6F8C]">Las flechas muestran el destino de cada respuesta. Para editar, abre la tarjeta de esta pregunta arriba.</p>
        </div>}
        {questions.some((question) => numbering?.[question.nodeKey]?.reachable === false) && <p className="text-xs text-amber-700">Hay preguntas sin conexión desde P1. Conéctalas o elimínalas antes de publicar.</p>}
    </div>;
};
