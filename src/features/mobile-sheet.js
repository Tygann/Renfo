// @ts-check

const MOBILE_SHEET_SNAP_STATES = Object.freeze(["peek", "mid", "full"]);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundPx(value) {
  return Math.round(Number(value) || 0);
}

function getSnapIndex(snap) {
  return MOBILE_SHEET_SNAP_STATES.indexOf(snap);
}

function getAdjacentSnap(snap, direction) {
  const currentIndex = getSnapIndex(snap);
  if (currentIndex === -1) return snap;
  const nextIndex = clamp(
    currentIndex + direction,
    0,
    MOBILE_SHEET_SNAP_STATES.length - 1,
  );
  return MOBILE_SHEET_SNAP_STATES[nextIndex];
}

function getNearestSnap(offset, offsets) {
  let nearest = "peek";
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const snap of MOBILE_SHEET_SNAP_STATES) {
    const distance = Math.abs(offset - offsets[snap]);
    if (distance < nearestDistance) {
      nearest = snap;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function createEmptyMetrics() {
  return {
    topGap: 0,
    bottomGap: 0,
    peekVisible: 0,
    midVisible: 0,
    fullVisible: 0,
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
    isMobileViewport,
    getViewportHeight,
    getTopGap,
    getBottomGap,
    onStateChange,
  } = options;

  let state = {
    mode: "list",
    snap: "peek",
    lockReason: null,
  };
  let metrics = createEmptyMetrics();
  let currentOffset = 0;
  let lastUnlockedListSnap = "peek";
  let lastMeasuredHeaderHeight = 0;
  let drag = null;
  let animationFrame = null;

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

  function getTargetSnap() {
    if (state.mode === "detail") return "full";
    if (state.lockReason === "search") return "full";
    return state.snap;
  }

  function getOffsetForSnap(snap) {
    return metrics.offsets[snap] ?? metrics.offsets.peek;
  }

  function updateShellStyles() {
    if (!shell) return;
    if (!isMobileViewport()) {
      shell.style.removeProperty("height");
      shell.style.removeProperty("transform");
      shell.style.removeProperty("--mobile-sheet-offset");
      shell.style.removeProperty("--mobile-sheet-visible-height");
      host?.removeAttribute("data-mode");
      host?.removeAttribute("data-snap");
      host?.removeAttribute("data-lock");
      shell.removeAttribute("data-mode");
      shell.removeAttribute("data-snap");
      shell.removeAttribute("data-lock");
      return;
    }

    shell.style.height = `${roundPx(metrics.fullVisible)}px`;
    shell.style.transform = `translate3d(0, ${roundPx(currentOffset)}px, 0)`;
    shell.style.setProperty("--mobile-sheet-offset", `${roundPx(currentOffset)}px`);
    shell.style.setProperty(
      "--mobile-sheet-visible-height",
      `${roundPx(getVisibleHeight())}px`,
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

  function applyOffset(nextOffset, options = {}) {
    const { preserveSnap = false } = options;
    currentOffset = clamp(
      roundPx(nextOffset),
      metrics.offsets.full,
      metrics.offsets.peek,
    );

    if (state.mode === "detail") {
      state.snap = "full";
    } else if (state.lockReason === "search") {
      state.snap = "full";
    } else if (!preserveSnap) {
      state.snap = getNearestSnap(currentOffset, metrics.offsets);
      lastUnlockedListSnap = state.snap;
    }

    emitStateChange();
  }

  function animateToOffset(targetOffset) {
    stopAnimation();
    const startOffset = currentOffset;
    const distance = targetOffset - startOffset;
    if (Math.abs(distance) <= 1) {
      applyOffset(targetOffset);
      return;
    }

    const duration = Math.max(180, Math.min(280, Math.abs(distance) * 1.1));
    const startTime = performance.now();
    shell?.classList.add("is-animating");

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      applyOffset(startOffset + distance * eased, { preserveSnap: false });

      if (progress < 1) {
        animationFrame = requestAnimationFrame(step);
        return;
      }

      applyOffset(targetOffset);
      shell?.classList.remove("is-animating");
      animationFrame = null;
    };

    animationFrame = requestAnimationFrame(step);
  }

  function commitSnap(nextSnap, options = {}) {
    const { animate = true, preserveUnlockedSnap = false } = options;
    if (state.mode !== "detail" && state.lockReason == null && !preserveUnlockedSnap) {
      lastUnlockedListSnap = nextSnap;
    }
    state.snap = nextSnap;
    const targetOffset = getOffsetForSnap(nextSnap);
    if (!isMobileViewport()) {
      currentOffset = targetOffset;
      emitStateChange();
      return;
    }
    if (!animate) {
      stopAnimation();
      applyOffset(targetOffset, { preserveSnap: true });
      return;
    }
    animateToOffset(targetOffset);
  }

  function computeMetrics() {
    const nextMetrics = createEmptyMetrics();
    const measuredHeaderHeight = roundPx(
      listHeader?.getBoundingClientRect?.().height ?? 0,
    );
    if (measuredHeaderHeight > 0) {
      lastMeasuredHeaderHeight = measuredHeaderHeight;
    }

    const headerHeight = Math.max(lastMeasuredHeaderHeight, 0);
    const peekVisible = Math.max(96, headerHeight);
    const viewportHeight = Math.max(0, roundPx(getViewportHeight()));
    const topGap = Math.max(0, roundPx(getTopGap()));
    const bottomGap = Math.max(0, roundPx(getBottomGap()));
    const availableHeight = Math.max(peekVisible, viewportHeight - topGap - bottomGap);
    const fullVisible = Math.max(peekVisible, roundPx(availableHeight));
    const midVisible = Math.max(
      peekVisible,
      Math.min(
        fullVisible - 88,
        roundPx(Math.max(peekVisible + 132, availableHeight * 0.42)),
      ),
    );

    nextMetrics.topGap = topGap;
    nextMetrics.bottomGap = bottomGap;
    nextMetrics.peekVisible = peekVisible;
    nextMetrics.midVisible = midVisible;
    nextMetrics.fullVisible = fullVisible;
    nextMetrics.offsets = {
      peek: Math.max(0, fullVisible - peekVisible),
      mid: Math.max(0, fullVisible - midVisible),
      full: 0,
    };
    metrics = nextMetrics;
    shell?.style.setProperty("--mobile-sheet-full-height", `${fullVisible}px`);
  }

  function syncViewport() {
    stopAnimation();
    shell?.classList.remove("is-dragging");

    if (!isMobileViewport()) {
      drag = null;
      currentOffset = 0;
      emitStateChange();
      return;
    }

    computeMetrics();
    applyOffset(getOffsetForSnap(getTargetSnap()), { preserveSnap: true });
  }

  function setSnap(nextSnap, options = {}) {
    if (state.mode !== "list" || state.lockReason != null) return;
    commitSnap(nextSnap, options);
  }

  function setSearchFocused(searchFocused) {
    if (!isMobileViewport() || state.mode !== "list") return;

    if (searchFocused) {
      if (state.lockReason === "search") {
        commitSnap("full", { animate: false, preserveUnlockedSnap: true });
        return;
      }
      state.lockReason = "search";
      commitSnap("full", { animate: false, preserveUnlockedSnap: true });
      return;
    }

    if (state.lockReason !== "search") return;
    state.lockReason = null;
    commitSnap(lastUnlockedListSnap, { animate: false, preserveUnlockedSnap: true });
  }

  function setMode(nextMode, options = {}) {
    const { animate = false } = options;
    if (nextMode === "detail") {
      state.mode = "detail";
      state.lockReason = "detail";
      commitSnap("full", { animate, preserveUnlockedSnap: true });
      return;
    }

    if (state.lockReason === "detail") {
      state.lockReason = null;
    }
    state.mode = "list";
    commitSnap(lastUnlockedListSnap, { animate, preserveUnlockedSnap: true });
  }

  function handlePointerDown(event) {
    if (!isMobileViewport()) return;
    if (state.mode !== "list" || state.lockReason != null) return;
    if (event.target?.closest?.("button, a, input, select, textarea, label")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    stopAnimation();
    drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startOffset: currentOffset,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocityY: 0,
    };
    shell?.classList.add("is-dragging");
    listHeader?.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  function handlePointerMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    computeMetrics();
    const deltaY = event.clientY - drag.startY;
    const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
    const frameDelta = event.clientY - drag.lastY;
    drag.velocityY = frameDelta / elapsed;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
    applyOffset(drag.startOffset + deltaY);
    event.preventDefault();
  }

  function handlePointerUp(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    shell?.classList.remove("is-dragging");
    const nearest = getNearestSnap(currentOffset, metrics.offsets);
    const releaseVelocity = drag.velocityY;
    const flingThreshold = 0.35;
    let targetSnap = nearest;

    if (Math.abs(releaseVelocity) >= flingThreshold) {
      targetSnap =
        releaseVelocity < 0 ? getAdjacentSnap(nearest, 1) : getAdjacentSnap(nearest, -1);
    }

    drag = null;
    commitSnap(targetSnap, { animate: true });
  }

  listGrabber?.addEventListener("pointerdown", handlePointerDown);
  listHeader?.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("pointermove", handlePointerMove, { passive: false });
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerUp);

  return {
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
    setSearchFocused,
    setSnap,
    syncViewport,
  };
}

export { MOBILE_SHEET_SNAP_STATES, createMobileSheetController };
