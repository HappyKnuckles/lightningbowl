/**
 * The element an iOS card modal ("sheet" that pushes the page back) presents from.
 *
 * Looked up as the `ion-app` element rather than `.ion-page`: `ion-app` only gets
 * its `ion-page` class once Ionic has hydrated it, and the start tab's components
 * initialise before that on a cold start. `.ion-page` was then null there, and a
 * modal without a presenting element opens full screen instead of as a card.
 */
export function getPresentingElement(): HTMLElement | null {
  return document.querySelector('ion-app');
}
