import { useState, useEffect, useRef, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import DraggableBlock from "./DraggableBlock";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

interface BlockEditorProps {
  pageId: string;
  initialBlocks: any[];
  focusBlockId?: string | null;
}

export default function BlockEditor({ pageId, initialBlocks, focusBlockId }: BlockEditorProps) {
  // Initialize blocks once, never resync on prop changes
  const [blocks, setBlocks] = useState(() => initialBlocks);
  const blockRefsMap = useRef<Map<string, HTMLDivElement>>(new Map());
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingUpdatesRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const createBlockMutation = trpc.blocks.create.useMutation();
  const updateBlockMutation = trpc.blocks.update.useMutation();
  const deleteBlockMutation = trpc.blocks.delete.useMutation();
  const reorderBlocksMutation = trpc.blocks.reorder.useMutation();

  // Reset blocks when pageId changes (page switching)
  useEffect(() => {
    setBlocks(initialBlocks);
    // Clear block refs map when switching pages
    blockRefsMap.current.clear();
  }, [pageId, initialBlocks]);

  useEffect(() => {
    return () => {
      saveTimersRef.current.forEach((timer) => clearTimeout(timer));
      saveTimersRef.current.clear();
      pendingUpdatesRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!focusBlockId) return;

    requestAnimationFrame(() => {
      const target = blockRefsMap.current.get(focusBlockId);
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.add("search-focus-ring");
      window.setTimeout(() => target.classList.remove("search-focus-ring"), 1200);
    });
  }, [focusBlockId, blocks]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleAddBlock = useCallback(async (index?: number) => {
    const insertIndex = typeof index === 'number' ? index + 1 : blocks.length;
    const parentBlockId = typeof index === "number" ? blocks[index]?.parentBlockId ?? null : null;
    
    // Create block optimistically
    const newBlockId = `temp-${Date.now()}`;
    const newBlock = {
      id: newBlockId,
      type: "paragraph",
      content: "",
      orderIndex: insertIndex,
      pageId,
      parentBlockId,
    };

    const newBlocks = [...blocks];
    newBlocks.splice(insertIndex, 0, newBlock);
    setBlocks(newBlocks);

    // Persist to server
    try {
      const result = await createBlockMutation.mutateAsync({
        pageId,
        type: "paragraph",
        content: "",
        orderIndex: insertIndex,
        parentBlockId: parentBlockId || undefined,
      });

      // Replace temp ID with real ID
      setBlocks((prevBlocks) =>
        prevBlocks.map((b) =>
          b.id === newBlockId ? { ...b, id: result.id } : b
        )
      );

      // Auto-focus new block using requestAnimationFrame for reliable DOM timing
      requestAnimationFrame(() => {
        const newBlockRef = blockRefsMap.current.get(result.id);
        if (newBlockRef) {
          newBlockRef.focus();
          // Move cursor to start
          const range = document.createRange();
          const sel = window.getSelection();
          range.selectNodeContents(newBlockRef);
          range.collapse(true); // true means collapse to start
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
      });
    } catch (error) {
      console.error("Failed to create block:", error);
      // Remove optimistic block on error
      setBlocks((prevBlocks) => prevBlocks.filter((b) => b.id !== newBlockId));
    }
  }, [pageId, blocks, createBlockMutation]);

  const handleBlockChange = useCallback(
    (blockId: string, updates: any) => {
      // Update local state immediately
      setBlocks((prevBlocks) =>
        prevBlocks.map((b) => (b.id === blockId ? { ...b, ...updates } : b))
      );

      // Persist to server after the user pauses, while keeping the editor optimistic.
      const pendingUpdates = {
        ...(pendingUpdatesRef.current.get(blockId) ?? {}),
        ...updates,
      };
      pendingUpdatesRef.current.set(blockId, pendingUpdates);

      const existingTimer = saveTimersRef.current.get(blockId);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        const queuedUpdates = pendingUpdatesRef.current.get(blockId);
        if (!queuedUpdates) return;
        updateBlockMutation.mutate({ id: blockId, pageId, ...queuedUpdates });
        pendingUpdatesRef.current.delete(blockId);
        saveTimersRef.current.delete(blockId);
      }, 500);
      saveTimersRef.current.set(blockId, timer);
    },
    [pageId, updateBlockMutation]
  );

  const handleBlockIndent = useCallback(
    (blockId: string, direction: "in" | "out") => {
      const index = blocks.findIndex((block) => block.id === blockId);
      if (index === -1) return;

      const block = blocks[index];
      if (direction === "in") {
        const previousBlock = blocks[index - 1];
        if (!previousBlock || previousBlock.id === block.parentBlockId) return;
        handleBlockChange(blockId, { parentBlockId: previousBlock.id });
        return;
      }

      const parentBlock = blocks.find((candidate) => candidate.id === block.parentBlockId);
      handleBlockChange(blockId, { parentBlockId: parentBlock?.parentBlockId ?? null });
    },
    [blocks, handleBlockChange]
  );

  const getBlockDepth = useCallback((block: any) => {
    let depth = 0;
    let parentId = block.parentBlockId;
    const visited = new Set<string>();

    while (parentId && !visited.has(parentId) && depth < 6) {
      visited.add(parentId);
      const parent = blocks.find((candidate) => candidate.id === parentId);
      if (!parent) break;
      depth += 1;
      parentId = parent.parentBlockId;
    }

    return depth;
  }, [blocks]);

  const handleBlockDelete = useCallback(
    (blockId: string) => {
      const index = blocks.findIndex(b => b.id === blockId);
      
      // Remove from local state
      setBlocks((prevBlocks) => prevBlocks.filter((b) => b.id !== blockId));

      // Persist deletion
      deleteBlockMutation.mutate({ id: blockId, pageId });

      // Focus nearest block
      requestAnimationFrame(() => {
        const nearestBlock = blocks[index + 1] || blocks[index - 1];
        if (nearestBlock) {
          const ref = blockRefsMap.current.get(nearestBlock.id);
          if (ref) {
            ref.focus();
            // Move cursor to end
            const range = document.createRange();
            const sel = window.getSelection();
            range.selectNodeContents(ref);
            range.collapse(false);
            sel?.removeAllRanges();
            sel?.addRange(range);
          }
        }
      });
    },
    [pageId, deleteBlockMutation, blocks]
  );

  const handleBlockReorder = useCallback(
    (fromIndex: number, toIndex: number) => {
      const newBlocks = [...blocks];
      const [removed] = newBlocks.splice(fromIndex, 1);
      newBlocks.splice(toIndex, 0, removed);
      setBlocks(newBlocks);

      const blockIds = newBlocks.map((b) => b.id);
      reorderBlocksMutation.mutate({ pageId, blockIds });
    },
    [blocks, pageId, reorderBlocksMutation]
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = blocks.findIndex((b) => b.id === active.id);
      const newIndex = blocks.findIndex((b) => b.id === over.id);

      if (oldIndex !== -1 && newIndex !== -1) {
        handleBlockReorder(oldIndex, newIndex);
      }
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={blocks.map((b) => b.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-1">
          {blocks.map((block, index) => (
            <DraggableBlock
              key={block.id}
              block={block}
              index={index}
              totalBlocks={blocks.length}
              depth={getBlockDepth(block)}
              onChange={(updates) => handleBlockChange(block.id, updates)}
              onDelete={() => handleBlockDelete(block.id)}
              onReorder={(toIndex) => handleBlockReorder(index, toIndex)}
              onAddBlockAfter={() => handleAddBlock(index)}
              onIndent={(direction) => handleBlockIndent(block.id, direction)}
              blockRef={(el) => {
                if (el) blockRefsMap.current.set(block.id, el);
                else blockRefsMap.current.delete(block.id);
              }}
            />
          ))}
        </div>
      </SortableContext>

      <Button
        variant="ghost"
        size="sm"
        onClick={() => handleAddBlock()}
        className="mt-4 text-muted-foreground hover:text-foreground"
      >
        <Plus className="w-4 h-4 mr-2" />
        Add a block
      </Button>
    </DndContext>
  );
}
