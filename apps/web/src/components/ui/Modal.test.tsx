import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Modal, ModalClose } from './Modal';

function Example({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  return (
    <Modal
      trigger={<Button>Abrir diálogo</Button>}
      title="Descer ao vale?"
      headingLevel={3}
      description="Ninguém volta pelo mesmo caminho."
      onOpenChange={onOpenChange}
    >
      <p>O grupo desce junto.</p>
      <ModalClose>Ficar</ModalClose>
      <Button>Descer</Button>
    </Modal>
  );
}

function Controlled() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        De fora
      </button>
      <Modal open={open} onOpenChange={setOpen} title="Aviso">
        <p>Texto do aviso.</p>
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('shows nothing until the trigger opens it', () => {
    render(<Example />);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Abrir diálogo' })).toBeTruthy();
  });

  it('opens by the trigger into a dialog named by the title of the frame', async () => {
    render(<Example />);

    fireEvent.click(screen.getByRole('button', { name: 'Abrir diálogo' }));

    const dialog = await screen.findByRole('dialog', { name: 'Descer ao vale?' });
    const heading = screen.getByRole('heading', { level: 3, name: 'Descer ao vale?' });
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(dialog.classList.contains('ui-frame')).toBe(true);
    expect(dialog.classList.contains('ui-modal')).toBe(true);
    expect(dialog.contains(screen.getByText('O grupo desce junto.'))).toBe(true);
  });

  it('describes the dialog with the line under the title', async () => {
    render(<Example />);

    fireEvent.click(screen.getByRole('button', { name: 'Abrir diálogo' }));

    const dialog = await screen.findByRole('dialog');
    const describedBy = dialog.getAttribute('aria-describedby');
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe(
      'Ninguém volta pelo mesmo caminho.',
    );
  });

  it('moves the focus inside when it opens', async () => {
    render(<Example />);

    fireEvent.click(screen.getByRole('button', { name: 'Abrir diálogo' }));

    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  });

  it('closes with Esc and gives the focus back to the trigger', async () => {
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const trigger = screen.getByRole('button', { name: 'Abrir diálogo' });
    act(() => trigger.focus());
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('closes with the ModalClose button', async () => {
    render(<Example />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir diálogo' }));
    await screen.findByRole('dialog');

    fireEvent.click(screen.getByRole('button', { name: 'Ficar' }));

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('can be controlled by the page, with no trigger', async () => {
    render(<Controlled />);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'De fora' }));

    expect(await screen.findByRole('dialog', { name: 'Aviso' })).toBeTruthy();
  });
});
