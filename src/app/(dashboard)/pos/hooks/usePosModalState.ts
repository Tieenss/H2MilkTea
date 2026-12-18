'use client';

import { useState, useCallback } from 'react';
import type { CartItem, ModalState } from '../types/pos';

export function usePosModalState() {
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showTableQRModal, setShowTableQRModal] = useState(false);

  const [modalState, setModalState] = useState<ModalState>({
    showTableModal: false,
    showCheckoutModal: false,
    showTransferModal: false,
    showNoteModal: false,
    showClearConfirmation: false,
    selectedItemForNote: null,
    noteInput: '',
  });

  const updateModalState = useCallback((updates: Partial<ModalState>) => {
    setModalState((prev) => ({ ...prev, ...updates }));
  }, []);

  const setShowTableModal = useCallback(
    (show: boolean) => updateModalState({ showTableModal: show }),
    [updateModalState]
  );

  const setShowCheckoutModal = useCallback(
    (show: boolean) => updateModalState({ showCheckoutModal: show }),
    [updateModalState]
  );

  const setShowTransferModal = useCallback(
    (show: boolean) => updateModalState({ showTransferModal: show }),
    [updateModalState]
  );

  const setShowNoteModal = useCallback(
    (show: boolean) => updateModalState({ showNoteModal: show }),
    [updateModalState]
  );

  const setShowClearConfirmation = useCallback(
    (show: boolean) => updateModalState({ showClearConfirmation: show }),
    [updateModalState]
  );

  const setSelectedItemForNote = useCallback(
    (item: CartItem | null) => updateModalState({ selectedItemForNote: item }),
    [updateModalState]
  );

  const setNoteInput = useCallback(
    (note: string) => updateModalState({ noteInput: note }),
    [updateModalState]
  );

  return {
    modalState,
    showCustomerModal,
    setShowCustomerModal,
    showTableQRModal,
    setShowTableQRModal,
    updateModalState,
    setShowTableModal,
    setShowCheckoutModal,
    setShowTransferModal,
    setShowNoteModal,
    setShowClearConfirmation,
    setSelectedItemForNote,
    setNoteInput,
  };
}
