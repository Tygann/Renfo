# Shared search bar

Use `initializeSearchBar(root, input, clear)` from `src/features/search-bar.js`
with a container, a `type="search"` input, and a button labeled for clearing
that input. The initializer supplies the icons and shared presentation classes.
Call the app's Lucide icon refresh after initialization.

The component controls clear-button visibility and clears the input while
restoring focus. It dispatches a bubbling `input` event; each view owns its
filtering behavior. After programmatically changing the input value, dispatch
that event to synchronize the clear button.

Shared `.searchBar*` styles in `styles/ui.css` and `styles/mobile.css` define
the shape, sizing, icon alignment, and clear-button appearance. Keep spacing
around the component in the consuming view's styles.
