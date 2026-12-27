// @ts-check

const MOBILE_SHEET_SNAP_STATES = Object.freeze(["peek", "mid", "full"]);
const SNAP_ORDERS_BY_MODE = Object.freeze({
  list: Object.freeze(["peek", "mid", "full"]),
  detail: Object.freeze(["mid", "full"]),
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundPx(value) {
  return Math.round(Number(value) || 0);
}

function getSnapOrder(mode = "list") {
  return SNAP_ORDERS_BY_MODE[mode] ?? SNAP_ORDERS_BY_MODE.list;
}

function clampSnapToMode(snap, mode = "list") {
  const allowedSnaps = getSnapOrder(mode);
  if (allowedSnaps.includes(snap)) return snap;

  const globalIndex = MOBILE_SHEET_SNAP_STATES.indexOf(snap);
  if (globalIndex === -1) {
    return allowedSnaps[0] ?? "peek";
  }

  const firstAllowedIndex = MOBILE_SHEET_SNAP_STATES.indexOf(allowedSnaps[0] ?? "peek");
  const lastAllowedIndex = MOBILE_SHEET_SNAP_STATES.indexOf(
    allowedSnaps[allowedSnaps.length - 1] ?? "full",
  );

  if (globalIndex <= firstAllowedIndex) {
    return allowedSnaps[0] ?? "peek";
  }

  if (globalIndex >= lastAllowedIndex) {
    return allowedSnaps[allowedSnaps.length - 1] ?? "full";
  }

  return allowedSnaps[0] ?? "peek";
}

function getNearestSnap(offset, offsets, snapOrder) {
  const snaps =
    Array.isArray(snapOrder) && snapOrder.length > 0
      ? snapOrder
      : MOBILE_SHEET_SNAP_STATES;
  let nearest = snaps[0] ?? "peek";
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const snap of snaps) {
    const distance = Math.abs(offset - (offsets[snap] ?? 0));
    if (distance < nearestDistance) {
      nearest = snap;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function getAdjacentSnap(snap, direction, snapOrder) {
  const snaps =
    Array.isArray(snapOrder) && snapOrder.length > 0
      ? snapOrder
      : MOBILE_SHEET_SNAP_STATES;
  const currentIndex = snaps.indexOf(snap);
  if (currentIndex === -1) {
    return direction < 0 ? (snaps[snaps.length - 1] ?? "full") : (snaps[0] ?? "peek");
  }
  const nextIndex = clamp(currentIndex + direction, 0, snaps.length - 1);
  return snaps[nextIndex] ?? snap;
}

function createEmptyMetrics() {
  return {
    topGap: 0,
    bottomGap: 0,
    peekVisible: 0,
    midVisible: 0,
    fullVisible: 0,
    headerHeights: {
      list: 0,
      detail: 0,
    },
    offsets: {
      peek: 0,
      mid: 0,
      full: 0,
    },
  };
}

function createMobileSheetController(options) {
  const {
    host,
    shell,
    listHeader,
    listGrabber,
    detailHeader,
    detailGrabber,
    isMobileViewport,
    getViewportHeight,
    getTopGap,
    getBottomGap,
    getMinimumPeekHeight = () => 96,
    getMidViewportFraction = () => 0.46,
    onStateChange,
    onDismissRequest,
  } = options;

  let state = {
    mode: "list",
    snap: "peek",
    lockReason: null,
  };
  let metrics = createEmptyMetrics();
  let currentOffset = 0;
  let lastUnlockedSnapByMode = {
    list: "peek",
    detail: "mid",
  };
  let lastMeasuredHeaderHeights = {
    list: 0,
    detail: 0,
  };
  let drag = null;
  let animationFrame = null;
  const reducedMotionMedia =
    window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;

  function prefersReducedMotion() {
    return Boolean(reducedMotionMedia?.matches);
  }

  function getAllowedSnaps(mode = state.mode, lockReason = state.lockReason) {
    if (lockReason != null) return ["full"];
    return getSnapOrder(mode);
  }

  function getFallbackSnap(mode = state.mode) {
    return mode === "detail" ? "mid" : "peek";
  }

  function getUnlockedSnapForMode(mode = state.mode) {
    if (state.mode === mode && state.lockReason == null) {
      return normalizeSnapForState(state.snap, mode, null);
    }
    return normalizeSnapForState(lastUnlockedSnapByMode[mode], mode, null);
  }

  function normalizeSnapForState(snap, mode = state.mode, lockReason = state.lockReason) {
    const allowedSnaps = getAllowedSnaps(mode, lockReason);
    if (allowedSnaps.includes(snap)) return snap;

    if (lockReason != null) return "full";

    const rememberedSnap = lastUnlockedSnapByMode[mode];
    if (allowedSnaps.includes(rememberedSnap)) return rememberedSnap;
    return allowedSnaps[allowedSnaps.length - 1] ?? getFallbackSnap(mode);
  }

  function stopAnimation() {
    if (animationFrame != null) {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
    }
    shell?.classList.remove("is-animating");
  }

  function getVisibleHeight() {
    if (!isMobileViewport()) return 0;
    return Math.max(0, roundPx(metrics.fullVisible - currentOffset));
  }

  function getSheetFullness() {
    const allowedSnaps = getAllowedSnaps();
    const maxOffset = Math.max(
      ...allowedSnaps.map((snap) => metrics.offsets[snap] ?? 0),
      0,
    );
    if (maxOffset <= 0) return 1;
    return clamp(1 - currentOffset / maxOffset, 0, 1);
  }

  function getEdgeExpansion() {
    const midOffset = metrics.offsets.mid ?? metrics.offsets.peek ?? 0;
    const fullOffset = metrics.offsets.full ?? 0;
    if (midOffset <= fullOffset) return 1;
    if (currentOffset >= midOffset) return 0;
    if (currentOffset <= fullOffset) return 1;
    return clamp((midOffset - currentOffset) / (midOffset - fullOffset), 0, 1);
  }

  function updateShellStyles() {
    if (!shell) return;
    if (!isMobileViewport()) {
      shell.style.removeProperty("height");
      shell.style.removeProperty("transform");
      shell.style.removeProperty("--mobile-sheet-offset");
      shell.style.removeProperty("--mobile-sheet-visible-height");
      shell.style.removeProperty("--mobile-sheet-full-height");
      shell.style.removeProperty("--mobile-sheet-fullness");
      shell.style.removeProperty("--mobile-sheet-floatingness");
      shell.style.removeProperty("--mobile-sheet-edge-expansion");
      shell.style.removeProperty("--mobile-sheet-edge-floatingness");
      host?.removeAttribute("data-mode");
      host?.removeAttribute("data-snap");
      host?.removeAttribute("data-lock");
      shell.removeAttribute("data-mode");
      shell.removeAttribute("data-snap");
      shell.removeAttribute("data-lock");
      return;
    }

    shell.style.height = `${roundPx(getVisibleHeight())}px`;
    shell.style.removeProperty("transform");
    shell.style.setProperty("--mobile-sheet-offset", `${roundPx(currentOffset)}px`);
    shell.style.setProperty(
      "--mobile-sheet-visible-height",
      `${roundPx(getVisibleHeight())}px`,
    );
    shell.style.setProperty(
      "--mobile-sheet-full-height",
      `${roundPx(metrics.fullVisible)}px`,
    );
    const sheetFullness = getSheetFullness();
    const edgeExpansion = getEdgeExpansion();
    shell.style.setProperty("--mobile-sheet-fullness", sheetFullness.toFixed(4));
    shell.style.setProperty("--mobile-sheet-edge-expansion", edgeExpansion.toFixed(4));
    shell.style.setProperty(
      "--mobile-sheet-edge-floatingness",
      (1 - edgeExpansion).toFixed(4),
    );

    const lockValue = state.lockReason ?? "none";
    host?.setAttribute("data-mode", state.mode);
    host?.setAttribute("data-snap", state.snap);
    host?.setAttribute("data-lock", lockValue);
    shell.setAttribute("data-mode", state.mode);
    shell.setAttribute("data-snap", state.snap);
    shell.setAttribute("data-lock", lockValue);
  }

  function emitStateChange() {
    updateShellStyles();
    onStateChange?.({
      isMobileViewport: isMobileViewport(),
      mode: state.mode,
      snap: state.snap,
      lockReason: state.lockReason,
      visibleHeight: getVisibleHeight(),
      metrics,
      offset: currentOffset,
    });
  }

  function getOffsetBounds(allowedSnaps, options = {}) {
    const { metricsSource = metrics, allowDismissOvershoot = false } = options;
    const order =
      Array.isArray(allowedSnaps) && allowedSnaps.length > 0
        ? allowedSnaps
        : getAllowedSnaps();
    const minOffset = roundPx(
      Math.min(...order.map((snap) => metricsSource.offsets[snap] ?? 0)),
    );
    const maxOffset = roundPx(
      Math.max(...order.map((snap) => metricsSource.offsets[snap] ?? 0)),
    );
    if (!allowDismissOvershoot || state.mode !== "detail" || state.lockReason != null) {
      return { minOffset, maxOffset };
    }
    const dismissOvershoot = Math.max(96, roundPx(metricsSource.fullVisible * 0.15));
    return {
      minOffset,
      maxOffset: maxOffset + dismissOvershoot,
    };
  }

  function applyOffset(nextOffset, options = {}) {
    const {
      preserveSnap = false,
      metricsSource = metrics,
      allowedSnaps = getAllowedSnaps(),
      bounds = getOffsetBounds(allowedSnaps, { metricsSource }),
    } = options;
    currentOffset = clamp(roundPx(nextOffset), bounds.minOffset, bounds.maxOffset);

    if (state.lockReason != null) {
      state.snap = "full";
    } else if (!preserveSnap) {
      state.snap = getNearestSnap(currentOffset, metricsSource.offsets, allowedSnaps);
      lastUnlockedSnapByMode[state.mode] = state.snap;
    }

    emitStateChange();
  }

  function animateToOffset(targetOffset, options = {}) {
    stopAnimation();
    const { allowedSnaps = getAllowedSnaps() } = options;
    const bounds = getOffsetBounds(allowedSnaps);
    const clampedTargetOffset = clamp(targetOffset, bounds.minOffset, bounds.maxOffset);
    const startOffset = currentOffset;
    const distance = clampedTargetOffset - startOffset;
    if (Math.abs(distance) <= 1 || prefersReducedMotion()) {
      applyOffset(clampedTargetOffset, { preserveSnap: true, allowedSnaps, bounds });
      return;
    }

    const duration = Math.max(180, Math.min(280, Math.abs(distance) * 1.1));
    const startTime = performance.now();
    shell?.classList.add("is-animating");

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      applyOffset(startOffset + distance * eased, {
        preserveSnap: true,
        allowedSnaps,
        bounds,
      });

      if (progress < 1) {
        animationFrame = requestAnimationFrame(step);
        return;
      }

      animationFrame = null;
      shell?.classList.remove("is-animating");
      applyOffset(clampedTargetOffset, { preserveSnap: true, allowedSnaps, bounds });
    };

    animationFrame = requestAnimationFrame(step);
  }

  function commitSnap(nextSnap, options = {}) {
    const {
      animate = true,
      preserveUnlockedSnap = false,
      mode = state.mode,
      lockReason = state.lockReason,
    } = options;
    const allowedSnaps = getAllowedSnaps(mode, lockReason);
    const resolvedSnap = normalizeSnapForState(nextSnap, mode, lockReason);
    if (lockReason == null && !preserveUnlockedSnap) {
      lastUnlockedSnapByMode[mode] = resolvedSnap;
    }
    state.snap = resolvedSnap;
    const targetOffset = metrics.offsets[resolvedSnap] ?? 0;

    if (!isMobileViewport()) {
      currentOffset = targetOffset;
      emitStateChange();
      return;
    }

    if (!animate || prefersReducedMotion()) {
      stopAnimation();
      applyOffset(targetOffset, {
        preserveSnap: true,
        allowedSnaps,
        bounds: getOffsetBounds(allowedSnaps),
      });
      return;
    }

    animateToOffset(targetOffset, { allowedSnaps });
  }

  function computeMetrics() {
    const nextMetrics = createEmptyMetrics();
    const measuredListHeaderHeight = roundPx(
      listHeader?.getBoundingClientRect?.().height ?? 0,
    );
    const measuredDetailHeaderHeight = roundPx(
      detailHeader?.getBoundingClientRect?.().height ?? 0,
    );

    if (measuredListHeaderHeight > 0) {
      lastMeasuredHeaderHeights.list = measuredListHeaderHeight;
    }
    if (measuredDetailHeaderHeight > 0) {
      lastMeasuredHeaderHeights.detail = measuredDetailHeaderHeight;
    }

    const listHeaderHeight = Math.max(lastMeasuredHeaderHeights.list, 0);
    const detailHeaderHeight = Math.max(
      lastMeasuredHeaderHeights.detail,
      listHeaderHeight,
      0,
    );
    const viewportHeight = Math.max(0, roundPx(getViewportHeight()));
    const topGap = Math.max(0, roundPx(getTopGap()));
    const bottomGap = Math.max(0, roundPx(getBottomGap()));
    const peekVisible = Math.max(96, roundPx(getMinimumPeekHeight()), listHeaderHeight);
    const availableHeight = Math.max(peekVisible, viewportHeight - topGap - bottomGap);
    const fullVisible = Math.max(peekVisible, roundPx(availableHeight));
    const midVisible = Math.max(
      peekVisible,
      Math.min(
        fullVisible - 104,
        roundPx(
          Math.max(detailHeaderHeight + 160, availableHeight * getMidViewportFraction()),
        ),
      ),
    );

    nextMetrics.topGap = topGap;
    nextMetrics.bottomGap = bottomGap;
    nextMetrics.peekVisible = peekVisible;
    nextMetrics.midVisible = midVisible;
    nextMetrics.fullVisible = fullVisible;
    nextMetrics.headerHeights = {
      list: listHeaderHeight,
      detail: detailHeaderHeight,
    };
    nextMetrics.offsets = {
      peek: Math.max(0, fullVisible - peekVisible),
      mid: Math.max(0, fullVisible - midVisible),
      full: 0,
    };
    metrics = nextMetrics;
    shell?.style.setProperty("--mobile-sheet-full-height", `${fullVisible}px`);
  }

  function syncViewport() {
    if (drag) return;

    stopAnimation();
    shell?.classList.remove("is-dragging");

    if (!isMobileViewport()) {
      currentOffset = 0;
      emitStateChange();
      return;
    }

    computeMetrics();
    const resolvedSnap = normalizeSnapForState(state.snap);
    state.snap = resolvedSnap;
    applyOffset(metrics.offsets[resolvedSnap] ?? 0, {
      preserveSnap: true,
      allowedSnaps: getAllowedSnaps(),
      bounds: getOffsetBounds(getAllowedSnaps()),
    });
  }

  function setMode(nextMode, options = {}) {
    const { animate = false } = options;
    if (nextMode !== "list" && nextMode !== "detail") return;

    const previousMode = state.mode;
    if (state.mode === nextMode) {
      commitSnap(normalizeSnapForState(state.snap, nextMode), {
        animate,
        preserveUnlockedSnap: true,
        mode: nextMode,
        lockReason: state.lockReason,
      });
      return;
    }

    const sourceUnlockedSnap =
      state.lockReason == null
        ? normalizeSnapForState(state.snap, previousMode, null)
        : getUnlockedSnapForMode(previousMode);

    const nextUnlockedSnap =
      nextMode === "detail"
        ? clampSnapToMode(sourceUnlockedSnap, "detail")
        : getUnlockedSnapForMode("list");

    if (nextMode === "detail") {
      lastUnlockedSnapByMode.detail = nextUnlockedSnap;
    }

    state.mode = nextMode;
    const nextSnap = state.lockReason != null ? "full" : nextUnlockedSnap;
    commitSnap(nextSnap, {
      animate,
      preserveUnlockedSnap: true,
      mode: nextMode,
      lockReason: state.lockReason,
    });
  }

  function setLockReason(nextLockReason, options = {}) {
    const { animate = false } = options;
    if (nextLockReason === state.lockReason) {
      if (nextLockReason != null) {
        commitSnap("full", { animate, preserveUnlockedSnap: true });
      }
      return;
    }

    if (state.lockReason == null) {
      lastUnlockedSnapByMode[state.mode] = normalizeSnapForState(
        state.snap,
        state.mode,
        null,
      );
    }

    state.lockReason = nextLockReason ?? null;
    const nextSnap =
      state.lockReason != null
        ? "full"
        : normalizeSnapForState(lastUnlockedSnapByMode[state.mode], state.mode, null);
    commitSnap(nextSnap, { animate, preserveUnlockedSnap: true });
  }

  function setSnap(nextSnap, options = {}) {
    if (state.lockReason != null) return;
    const resolvedSnap = normalizeSnapForState(nextSnap, state.mode, null);
    commitSnap(resolvedSnap, options);
  }

  function canDragEventTarget(event) {
    if (event.target?.closest?.("button, a, input, select, textarea, label")) {
      return false;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return false;
    }
    return true;
  }

  function handlePointerDown(event) {
    if (!isMobileViewport()) return;
    if (state.lockReason != null) return;
    if (!canDragEventTarget(event)) return;
    if (state.mode !== "list" && state.mode !== "detail") return;

    stopAnimation();
    computeMetrics();

    const allowedSnaps = getAllowedSnaps();
    const bounds = getOffsetBounds(allowedSnaps, {
      metricsSource: metrics,
      allowDismissOvershoot: state.mode === "detail",
    });

    drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startOffset: currentOffset,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocityY: 0,
      mode: state.mode,
      allowedSnaps,
      metrics,
      bounds,
      dismissThreshold:
        state.mode === "detail"
          ? metrics.offsets.mid + Math.max(72, roundPx(metrics.fullVisible * 0.08))
          : Number.POSITIVE_INFINITY,
    };
    shell?.classList.add("is-dragging");
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  function handlePointerMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;

    const deltaY = event.clientY - drag.startY;
    const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
    const frameDelta = event.clientY - drag.lastY;
    drag.velocityY = frameDelta / elapsed;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;

    applyOffset(drag.startOffset + deltaY, {
      metricsSource: drag.metrics,
      allowedSnaps: drag.allowedSnaps,
      bounds: drag.bounds,
    });
    event.preventDefault();
  }

  function handlePointerUp(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;

    shell?.classList.remove("is-dragging");
    const currentDrag = drag;
    drag = null;

    const nearest = getNearestSnap(
      currentOffset,
      currentDrag.metrics.offsets,
      currentDrag.allowedSnaps,
    );
    const releaseVelocity = currentDrag.velocityY;
    const flingThreshold = 0.35;

    if (
      currentDrag.mode === "detail" &&
      state.lockReason == null &&
      (currentOffset >= currentDrag.dismissThreshold ||
        (releaseVelocity > flingThreshold &&
          currentOffset >= currentDrag.metrics.offsets.mid - 14))
    ) {
      onDismissRequest?.({ animate: true, source: "drag" });
      return;
    }

    let targetSnap = nearest;
    if (Math.abs(releaseVelocity) >= flingThreshold) {
      targetSnap =
        releaseVelocity < 0
          ? getAdjacentSnap(nearest, 1, currentDrag.allowedSnaps)
          : getAdjacentSnap(nearest, -1, currentDrag.allowedSnaps);
    }

    commitSnap(targetSnap, { animate: true });
  }

  listGrabber?.addEventListener("pointerdown", handlePointerDown);
  listHeader?.addEventListener("pointerdown", handlePointerDown);
  detailGrabber?.addEventListener("pointerdown", handlePointerDown);
  detailHeader?.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("pointermove", handlePointerMove, { passive: false });
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerUp);

  return {
    destroy() {
      stopAnimation();
      drag = null;
      shell?.classList.remove("is-dragging");
      listGrabber?.removeEventListener("pointerdown", handlePointerDown);
      listHeader?.removeEventListener("pointerdown", handlePointerDown);
      detailGrabber?.removeEventListener("pointerdown", handlePointerDown);
      detailHeader?.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    },
    getState() {
      return {
        mode: state.mode,
        snap: state.snap,
        lockReason: state.lockReason,
      };
    },
    getMetrics() {
      return metrics;
    },
    getVisibleHeight,
    setMode,
    setLockReason,
    setSnap,
    syncViewport,
  };
}

export { MOBILE_SHEET_SNAP_STATES, createMobileSheetController };
