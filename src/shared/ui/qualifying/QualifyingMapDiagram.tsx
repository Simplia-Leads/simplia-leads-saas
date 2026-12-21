import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { Maximize2, Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { answerName } from "@/domain/bre/qualifyingEditor";
import type { QualifyingQuestion } from "@/domain/bre/qualifyingTree";
import type { QualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";

type Kind = "question" | "qualify" | "handoff" | "disqualify" | "missing";
type DiagramNode = { id: string; x: number; y: number; title: string; detail: string; kind: Kind };
type DiagramEdge = { id: string; from: string; to: string; label: string; index: number; total: number };

// A dedicated lane between columns keeps labels away from nodes and gives each
// outgoing answer its own port. The viewport can still be zoomed and panned.
const WIDTH = 280;
const HEIGHT = 108;
const STEP_X = 570;
const STEP_Y = 182;
const LABEL_W = 178;
const LABEL_H = 46;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 1.8;

const outcome = (value?: string | null): Pick<DiagramNode, "title" | "kind"> => {
    if (value === "qualify") return { title: "Puede agendar", kind: "qualify" };
    if (value === "handoff") return { title: "Avisar al equipo", kind: "handoff" };
    if (value === "disqualify") return { title: "No aplica", kind: "disqualify" };
    return { title: "Revisar salida", kind: "missing" };
};

const wrap = (value: string, maxChars: number, maxLines: number): string[] => {
    const words = value.trim().split(/\s+/).filter(Boolean).flatMap((word) =>
        word.length > maxChars ? word.match(new RegExp(`.{1,${maxChars}}`, "g")) || [] : [word]);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (next.length > maxChars && line) { lines.push(line); line = word; }
        else line = next;
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines) return lines;
    const shown = lines.slice(0, maxLines);
    shown[maxLines - 1] = `${shown[maxLines - 1].slice(0, maxChars - 1)}…`;
    return shown;
};

const buildDiagram = (questions: QualifyingQuestion[], numbering?: Record<string, QualifyingQuestionNumbering>) => {
    const byKey = new Map(questions.map((question) => [question.nodeKey, question]));
    const root = questions.find((question) => question.isRoot);
    const nodes: DiagramNode[] = [];
    const edges: DiagramEdge[] = [];
    const placed = new Map<string, DiagramNode>();
    const visiting = new Set<string>();
    let row = 0;
    let maxDepth = 0;

    const place = (question: QualifyingQuestion, depth: number): DiagramNode => {
        const prior = placed.get(question.nodeKey);
        if (prior) return prior;
        const node: DiagramNode = {
            id: question.nodeKey, x: 32 + depth * STEP_X, y: 0,
            title: `P${numbering?.[question.nodeKey]?.number ?? questions.indexOf(question) + 1}`,
            detail: question.question || "Pregunta sin texto", kind: "question",
        };
        placed.set(node.id, node);
        nodes.push(node);
        visiting.add(node.id);
        maxDepth = Math.max(maxDepth, depth);
        const branches = question.answerKind === "free_text"
            ? [{ label: "Cuando responde", next: question.nextQuestionKey, result: question.completionOutcome }]
            : question.options.map((option) => ({ label: answerName(option.label) || "Opción sin texto", next: option.nextQuestionKey, result: option.outcome }));
        if (!question.isRequired) branches.push({ label: "Sin respuesta", next: question.fallbackQuestionKey, result: question.fallbackOutcome });
        const childRows: number[] = [];
        for (const [index, branch] of branches.entries()) {
            const id = `${question.nodeKey}:${index}`;
            const target = branch.next ? byKey.get(branch.next) : undefined;
            if (target && !visiting.has(target.nodeKey)) {
                const child = place(target, depth + 1);
                childRows.push(child.y);
                edges.push({ id, from: node.id, to: child.id, label: branch.label, index, total: branches.length });
            } else {
                const end = target ? { title: "Revisar ciclo", kind: "missing" as const } : outcome(branch.result);
                const leaf: DiagramNode = {
                    id, x: 32 + (depth + 1) * STEP_X, y: 32 + row++ * STEP_Y,
                    title: end.title, detail: target ? "La flecha vuelve a una pregunta anterior" : "Fin de esta ruta", kind: end.kind,
                };
                nodes.push(leaf);
                childRows.push(leaf.y);
                edges.push({ id, from: node.id, to: leaf.id, label: branch.label, index, total: branches.length });
                maxDepth = Math.max(maxDepth, depth + 1);
            }
        }
        node.y = childRows.length ? (Math.min(...childRows) + Math.max(...childRows)) / 2 : 32 + row++ * STEP_Y;
        visiting.delete(node.id);
        return node;
    };
    if (root) place(root, 0);
    return { nodes, edges, width: 64 + maxDepth * STEP_X + WIDTH, height: Math.max(180, 64 + row * STEP_Y), rootKey: root?.nodeKey };
};

const nodeColors: Record<Kind, { fill: string; stroke: string }> = {
    question: { fill: "#F8F5FF", stroke: "#773AFB" },
    qualify: { fill: "#ECFDF5", stroke: "#059669" },
    handoff: { fill: "#FFF7ED", stroke: "#EA580C" },
    disqualify: { fill: "#F5F5F8", stroke: "#64748B" },
    missing: { fill: "#FEF2F2", stroke: "#DC2626" },
};

export const QualifyingMapDiagram = ({ questions, numbering, expanded = false }: {
    questions: QualifyingQuestion[];
    numbering?: Record<string, QualifyingQuestionNumbering>;
    expanded?: boolean;
}) => {
    const [selected, setSelected] = useState<string | null>(null);
    const [zoom, setZoom] = useState(1);
    const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>({});
    const viewport = useRef<HTMLDivElement>(null);
    const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
    const nodeDrag = useRef<{ id: string; x: number; y: number; offsetX: number; offsetY: number; moved: boolean } | null>(null);
    const suppressClick = useRef(false);
    const markerId = useId().replace(/:/g, "");
    const graph = useMemo(() => buildDiagram(questions, numbering), [questions, numbering]);
    const byId = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes]);
    const selectedQuestion = questions.find((question) => question.nodeKey === selected);
    const selectedEdge = graph.edges.find((edge) => edge.id === selected);
    const position = (node: DiagramNode) => ({ x: node.x + (offsets[node.id]?.x || 0), y: node.y + (offsets[node.id]?.y || 0) });

    useEffect(() => {
        const area = viewport.current;
        const root = graph.nodes.find((node) => node.id === graph.rootKey);
        if (area && root) {
            if (expanded) {
                const scale = Math.min((area.clientWidth - 24) / graph.width, (area.clientHeight - 24) / graph.height, 1);
                setZoom(Math.max(MIN_ZOOM, Math.round(scale * 100) / 100));
                area.scrollTo({ left: 0, top: 0 });
            } else {
                area.scrollLeft = 0;
                area.scrollTop = Math.max(0, root.y - area.clientHeight / 2);
            }
        }
    }, [expanded, graph.height, graph.rootKey, graph.nodes, graph.width]);

    const changeZoom = (next: number) => {
        const area = viewport.current;
        const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(next * 100) / 100));
        if (area) {
            const centerX = (area.scrollLeft + area.clientWidth / 2) / zoom;
            const centerY = (area.scrollTop + area.clientHeight / 2) / zoom;
            setZoom(clamped);
            requestAnimationFrame(() => {
                area.scrollLeft = centerX * clamped - area.clientWidth / 2;
                area.scrollTop = centerY * clamped - area.clientHeight / 2;
            });
        } else setZoom(clamped);
    };
    const fit = () => {
        const area = viewport.current;
        if (!area) return;
        const scale = Math.min((area.clientWidth - 24) / graph.width, (area.clientHeight - 24) / graph.height, 1);
        setZoom(Math.max(MIN_ZOOM, Math.round(scale * 100) / 100));
        area.scrollTo({ left: 0, top: 0 });
    };
    const resetView = () => {
        setOffsets({});
        setZoom(1);
        requestAnimationFrame(() => {
            const area = viewport.current;
            const root = graph.nodes.find((node) => node.id === graph.rootKey);
            if (area && root) area.scrollTo({ left: 0, top: Math.max(0, root.y - area.clientHeight / 2) });
        });
    };
    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === "touch" || event.button !== 0 || !viewport.current) return;
        drag.current = { x: event.clientX, y: event.clientY, left: viewport.current.scrollLeft, top: viewport.current.scrollTop, moved: false };
    };
    const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        const start = drag.current;
        if (!start || !viewport.current) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!start.moved && Math.abs(dx) + Math.abs(dy) > 4) {
            start.moved = true;
            event.currentTarget.setPointerCapture(event.pointerId);
        }
        if (start.moved) {
            viewport.current.scrollLeft = start.left - dx;
            viewport.current.scrollTop = start.top - dy;
        }
    };
    const onPointerUp = () => {
        suppressClick.current = drag.current?.moved === true;
        drag.current = null;
        if (suppressClick.current) window.setTimeout(() => { suppressClick.current = false; }, 0);
    };
    const onNodePointerDown = (event: PointerEvent<SVGGElement>, node: DiagramNode) => {
        if (event.pointerType === "touch" || event.button !== 0) return;
        event.stopPropagation();
        nodeDrag.current = { id: node.id, x: event.clientX, y: event.clientY,
            offsetX: offsets[node.id]?.x || 0, offsetY: offsets[node.id]?.y || 0, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
    };
    const onNodePointerMove = (event: PointerEvent<SVGGElement>, node: DiagramNode) => {
        const start = nodeDrag.current;
        if (!start || start.id !== node.id) return;
        event.stopPropagation();
        const dx = (event.clientX - start.x) / zoom;
        const dy = (event.clientY - start.y) / zoom;
        if (Math.abs(dx) + Math.abs(dy) > 4) start.moved = true;
        if (start.moved) setOffsets((current) => ({ ...current, [node.id]: {
            x: Math.max(-node.x, Math.min(graph.width - WIDTH - node.x, start.offsetX + dx)),
            y: Math.max(-node.y, Math.min(graph.height - HEIGHT - node.y, start.offsetY + dy)),
        } }));
    };
    const onNodePointerUp = (event: PointerEvent<SVGGElement>) => {
        if (!nodeDrag.current) return;
        event.stopPropagation();
        suppressClick.current = nodeDrag.current.moved;
        nodeDrag.current = null;
        if (suppressClick.current) window.setTimeout(() => { suppressClick.current = false; }, 0);
    };
    const select = (id: string) => { if (!suppressClick.current) setSelected(id); };

    if (!graph.rootKey) return <p>Marca una pregunta como inicio para ver el mapa.</p>;
    return <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-3 text-xs text-[#5F6F8C]" aria-label="Leyenda del mapa">
                <span>🟣 Pregunta</span><span>🟢 Puede agendar</span><span>🟠 Avisar al equipo</span><span>⚪ No aplica</span>
            </div>
            <div className="flex flex-wrap items-center gap-1" aria-label="Controles del mapa">
                <Button type="button" variant="outline" size="sm" onClick={() => changeZoom(zoom - 0.2)} aria-label="Alejar mapa" disabled={zoom <= MIN_ZOOM}><Minus className="h-4 w-4" /></Button>
                <span className="min-w-12 text-center text-xs text-[#5F6F8C]">{Math.round(zoom * 100)}%</span>
                <Button type="button" variant="outline" size="sm" onClick={() => changeZoom(zoom + 0.2)} aria-label="Acercar mapa" disabled={zoom >= MAX_ZOOM}><Plus className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="sm" onClick={fit} title="Mostrar todo el mapa"><Maximize2 className="mr-1 h-4 w-4" />Ajustar</Button>
                <Button type="button" variant="outline" size="sm" onClick={resetView} title="Restablecer tamaño y posición"><RotateCcw className="mr-1 h-4 w-4" />Restablecer</Button>
            </div>
        </div>
        <p className="text-xs text-[#5F6F8C]">Arrastra el fondo para moverte o una caja para separarla. Pulsa una pregunta o respuesta para leerla completa. Los cambios de posición son solo para esta vista.</p>
        <div ref={viewport} className={cn(
            "overflow-auto rounded-lg border border-[#DFDDED] bg-white cursor-grab active:cursor-grabbing select-none",
            expanded ? "h-[calc(100vh-13rem)] min-h-[300px]" : "max-h-[650px] min-h-[440px]",
        )}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            <svg width={graph.width * zoom} height={graph.height * zoom} viewBox={`0 0 ${graph.width} ${graph.height}`}
                role="img" aria-label="Mapa de preguntas con flechas desde la primera pregunta hasta cada resultado">
                <defs><marker id={markerId} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#94A3B8" /></marker></defs>
                {graph.edges.map((edge) => {
                    const from = byId.get(edge.from);
                    const to = byId.get(edge.to);
                    if (!from || !to) return null;
                    const fromPosition = position(from);
                    const toPosition = position(to);
                    const x1 = fromPosition.x + WIDTH;
                    const y1 = fromPosition.y + 18 + (edge.index + 1) * (HEIGHT - 36) / (edge.total + 1);
                    const x2 = toPosition.x;
                    const y2 = toPosition.y + HEIGHT / 2;
                    const lane = x1 + 36 + (edge.index % 4) * 10;
                    const labelX = x2 - LABEL_W - 30;
                    const labelY = y2 - LABEL_H / 2;
                    const active = selected === edge.id;
                    return <g key={edge.id} role="button" tabIndex={0} className="cursor-pointer"
                        onClick={() => select(edge.id)}
                        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(edge.id); } }}>
                        <path d={`M ${x1} ${y1} H ${lane} V ${y2} H ${x2 - 12}`}
                            fill="none" stroke={active ? "#773AFB" : "#94A3B8"} strokeWidth={active ? 3 : 2}
                            markerEnd={`url(#${markerId})`} />
                        <rect x={labelX} y={labelY} width={LABEL_W} height={LABEL_H} rx="8"
                            fill={active ? "#F8F5FF" : "#FFFFFF"} stroke={active ? "#773AFB" : "#D6DCE7"} />
                        <text x={labelX + 9} y={labelY + 18} fontSize="12" fill="#334155">
                            {wrap(edge.label, 27, 2).map((line, index) => <tspan key={index} x={labelX + 9} dy={index ? 16 : 0}>{line}</tspan>)}
                        </text>
                        <title>Si responde: {edge.label}</title>
                    </g>;
                })}
                {graph.nodes.map((node) => <g key={node.id} role={node.kind === "question" ? "button" : undefined}
                    tabIndex={node.kind === "question" ? 0 : undefined}
                    onPointerDown={(event) => onNodePointerDown(event, node)}
                    onPointerMove={(event) => onNodePointerMove(event, node)}
                    onPointerUp={onNodePointerUp} onPointerCancel={onNodePointerUp}
                    onClick={() => node.kind === "question" && select(node.id)}
                    onKeyDown={(event) => { if (node.kind === "question" && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); select(node.id); } }}
                    className="cursor-move">
                    <rect x={position(node).x} y={position(node).y} width={WIDTH} height={HEIGHT} rx="14"
                        fill={nodeColors[node.kind].fill} stroke={nodeColors[node.kind].stroke} strokeWidth={selected === node.id ? 3 : 1.5} />
                    <text x={position(node).x + 15} y={position(node).y + 26} fontSize="14" fontWeight="700" fill="#071D4F">{node.title}</text>
                    <text x={position(node).x + 15} y={position(node).y + 48} fontSize="12" fill="#475569">
                        {wrap(node.detail, 39, 3).map((line, index) => <tspan key={index} x={position(node).x + 15} dy={index ? 16 : 0}>{line}</tspan>)}
                    </text>
                    <title>{node.title}: {node.detail}</title>
                </g>)}
            </svg>
        </div>
        {selectedQuestion && <div className="rounded-lg border border-[#DFDDED] bg-white p-3 text-sm text-[#071D4F]">
            <strong>P{numbering?.[selectedQuestion.nodeKey]?.number ?? questions.indexOf(selectedQuestion) + 1}: {selectedQuestion.question}</strong>
            <ul className="mt-2 space-y-1 text-[#5F6F8C]">
                {selectedQuestion.answerKind === "free_text"
                    ? <li>Respuesta libre → {selectedQuestion.nextQuestionKey ? `siguiente pregunta` : outcome(selectedQuestion.completionOutcome).title}</li>
                    : selectedQuestion.options.map((option) => <li key={option.optionKey}>• {answerName(option.label) || "Opción sin texto"} → {option.nextQuestionKey ? `siguiente pregunta` : outcome(option.outcome).title}</li>)}
                {!selectedQuestion.isRequired && <li>• Sin respuesta → {selectedQuestion.fallbackQuestionKey ? "siguiente pregunta" : outcome(selectedQuestion.fallbackOutcome).title}</li>}
            </ul>
        </div>}
        {selectedEdge && <div className="rounded-lg border border-[#DFDDED] bg-white p-3 text-sm text-[#071D4F]">
            <strong>Si responde: {selectedEdge.label}</strong>
            <p className="mt-1 text-[#5F6F8C]">Desde {byId.get(selectedEdge.from)?.title} → {byId.get(selectedEdge.to)?.title}</p>
        </div>}
        {questions.some((question) => numbering?.[question.nodeKey]?.reachable === false) && <p className="text-xs text-amber-700">Hay preguntas sin conexión desde P1. Conéctalas o elimínalas antes de publicar.</p>}
    </div>;
};
