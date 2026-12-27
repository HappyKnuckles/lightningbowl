import { getPresentingElement } from './presenting-element.utils';

describe('getPresentingElement', () => {
  it('is the ion-app element, whether or not Ionic has given it the ion-page class yet', () => {
    const app = document.createElement('ion-app');
    document.body.appendChild(app);

    expect(getPresentingElement()).toBe(app);
    app.remove();
  });
});
