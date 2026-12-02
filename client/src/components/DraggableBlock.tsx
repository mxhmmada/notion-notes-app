import { useDndContext } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Block from "./Block";

interface DraggableBlockProps {
  block: any;
  index: number;
  totalBlocks: number;
  depth?: number;
  onChange: (updates: any) => void;
  onDelete: () => void;
  onReorder: (toIndex: number) => void;
  onAddBlockAfter: () => void;
  onIndent?: (direction: "in" | "out") => void;
  blockRef?: (element: HTMLDivElement | null) => void;
}

export default function DraggableBlock({
  block,
  index,
  totalBlocks,
  depth = 0,
  onChange,
  onDelete,
  onReorder,
  onAddBlockAfter,
  onIndent,
  blockRef,
}: DraggableBlockProps) {
  const { active, over } = useDndContext();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  const isDropTarget = over?.id === block.id && active?.id !== block.id;

  return (
    <div ref={setNodeRef} style={style} {...attributes} className="relative">
      {isDropTarget && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 left-0 right-0 z-10 h-0.5 rounded-full bg-primary shadow-[0_0_8px_hsl(var(--primary)/0.45)]"
        />
      )}
      <Block
        block={block}
        index={index}
        totalBlocks={totalBlocks}
        depth={depth}
        onChange={onChange}
        onDelete={onDelete}
        onReorder={onReorder}
        onAddBlockAfter={onAddBlockAfter}
        onIndent={onIndent}
        dragHandleRef={setActivatorNodeRef}
        dragListeners={listeners}
        contentRefCallback={blockRef}
      />
    </div>
  );
}
