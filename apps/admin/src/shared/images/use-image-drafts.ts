import { useCallback, useEffect, useRef, useState } from "react";

import { i18n } from "~/lib/i18n";

import { createImageDraft, replaceImageDraftFile, revokeImageDraftPreview, validateImageFile } from "./image-draft";

import type { ImageDraft } from "./image-draft";

function useImageDraftCollection(createInitialDrafts: () => ImageDraft[]) {
  const [drafts, setDrafts] = useState(createInitialDrafts);
  const draftsRef = useRef(drafts);
  useEffect(() => {
    draftsRef.current = drafts;
  });

  useEffect(
    () => () => {
      for (const draft of draftsRef.current) revokeImageDraftPreview(draft);
    },
    [],
  );

  const replace = useCallback((id: string, file: File) => {
    setDrafts((current) => current.map((draft) => (draft.id === id ? replaceImageDraftFile({ draft, file }) : draft)));
  }, []);

  const remove = useCallback((id: string) => {
    setDrafts((current) => {
      const removed = current.find((draft) => draft.id === id);
      if (removed) revokeImageDraftPreview(removed);
      return current.filter((draft) => draft.id !== id);
    });
  }, []);

  const reset = useCallback((id: string) => {
    setDrafts((current) =>
      current.map((draft) => {
        if (draft.id !== id) return draft;
        revokeImageDraftPreview(draft);
        return { ...createImageDraft({ imageUrl: null }), changed: true };
      }),
    );
  }, []);

  const update = useCallback((id: string, patch: Partial<ImageDraft>) => {
    setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
  }, []);

  return { drafts, draftsRef, remove, replace, reset, setDrafts, update };
}

export function useImageDraft(initialUrl: string | null) {
  const { drafts, replace, reset, update, setDrafts } = useImageDraftCollection(() => [
    createImageDraft({ imageUrl: initialUrl }),
  ]);
  useEffect(() => {
    setDrafts((current) =>
      current.map((item) => {
        if (item.changed || item.file || item.imageUrl === initialUrl) return item;
        revokeImageDraftPreview(item);
        return createImageDraft({ imageUrl: initialUrl, id: item.id });
      }),
    );
  }, [initialUrl, setDrafts]);
  const accept = useCallback(
    () =>
      setDrafts((current) =>
        current.map((item) => ({
          ...item,
          file: null,
          changed: false,
          uploadId: undefined,
          transferred: undefined,
          status: "idle",
        })),
      ),
    [setDrafts],
  );
  const draft = drafts[0];
  if (!draft) throw new Error(i18n.t("images___No se pudo inicializar el borrador de imagen."));

  const remove = useCallback(() => reset(draft.id), [draft.id, reset]);
  const selectFile = useCallback((file: File) => replace(draft.id, file), [draft.id, replace]);

  return { draft, remove, selectFile, update, accept };
}

export function useImageGalleryDraft(initialUrls: string[], maximum = 20) {
  const { drafts, draftsRef, remove, replace, setDrafts, update } = useImageDraftCollection(() =>
    initialUrls.map((imageUrl) => createImageDraft({ imageUrl })),
  );
  const [changed, setChanged] = useState(false);
  const canonicalKey = JSON.stringify(initialUrls);
  const sourceKey = useRef(canonicalKey);
  useEffect(() => {
    const different = sourceKey.current !== canonicalKey;
    sourceKey.current = canonicalKey;
    if (!different || changed) return;
    setDrafts((current) => {
      for (const item of current) revokeImageDraftPreview(item);
      // eslint-disable-next-line typescript/no-unsafe-type-assertion -- stringified above
      const urls = JSON.parse(canonicalKey) as string[];
      return urls.map((imageUrl) => createImageDraft({ imageUrl }));
    });
  }, [canonicalKey, changed, setDrafts]);
  const accept = useCallback(() => {
    setChanged(false);
    setDrafts((current) =>
      current.map((item) => ({
        ...item,
        file: null,
        changed: false,
        uploadId: undefined,
        transferred: undefined,
        status: "idle",
      })),
    );
  }, [setDrafts]);
  const [error, setError] = useState<string>();

  const addFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      const remaining = maximum - draftsRef.current.length;
      if (files.length > remaining) {
        setError(i18n.t("images___La galería admite hasta {{maximum}} imágenes.", { maximum }));
        return;
      }
      const invalidFile = files.find((file) => validateImageFile(file));
      const validationError = invalidFile ? `${invalidFile.name}: ${validateImageFile(invalidFile)}` : null;
      if (validationError) {
        setError(validationError);
        return;
      }
      setError(undefined);
      setChanged(true);
      setDrafts((current) => [...current, ...files.map((file) => createImageDraft({ file, imageUrl: null }))]);
    },
    [draftsRef, maximum, setDrafts],
  );

  const move = useCallback(
    (id: string, target: number) => {
      setChanged(true);
      setDrafts((current) => {
        const index = current.findIndex((draft) => draft.id === id);
        if (index === -1 || !Number.isSafeInteger(target) || target < 0 || target >= current.length || index === target)
          return current;
        const next = [...current];
        const [draft] = next.splice(index, 1);
        if (!draft) return current;
        next.splice(target, 0, draft);
        return next;
      });
    },
    [setDrafts],
  );

  return {
    addFiles,
    accept,
    changed,
    drafts,
    error,
    move,
    remove: (id: string) => {
      setChanged(true);
      remove(id);
    },
    replace: (id: string, file: File) => {
      setChanged(true);
      replace(id, file);
    },
    update,
  };
}
