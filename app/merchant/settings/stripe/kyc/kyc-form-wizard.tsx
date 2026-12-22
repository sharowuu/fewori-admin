'use client';

import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Steps } from '@/components/fewori-ui';

const STEP_ITEMS = [
  { id: 'business', label: '企业信息' },
  { id: 'contact', label: '联系人' },
  { id: 'documents', label: '附件' },
  { id: 'submit', label: '提交' }
] as const;

export type KycStepId = (typeof STEP_ITEMS)[number]['id'];

type KycWizardContextValue = {
  step: KycStepId;
  setStep: (step: KycStepId) => void;
  goNext: () => void;
  goPrev: () => void;
};

const KycWizardContext = createContext<KycWizardContextValue | null>(null);

export function useKycWizard() {
  const ctx = useContext(KycWizardContext);
  if (!ctx) throw new Error('useKycWizard must be used inside KycFormWizard');
  return ctx;
}

/**
 * Pure UI step switcher. Keeps every pane mounted so a single save form can
 * still submit business + contact fields together; only visibility changes.
 */
export function KycFormWizard({ children }: { children: ReactNode }) {
  const [step, setStep] = useState<KycStepId>('business');

  const goNext = useCallback(() => {
    setStep(current => {
      const index = STEP_ITEMS.findIndex(item => item.id === current);
      return STEP_ITEMS[Math.min(index + 1, STEP_ITEMS.length - 1)]?.id ?? current;
    });
  }, []);

  const goPrev = useCallback(() => {
    setStep(current => {
      const index = STEP_ITEMS.findIndex(item => item.id === current);
      return STEP_ITEMS[Math.max(index - 1, 0)]?.id ?? current;
    });
  }, []);

  const value = useMemo(() => ({ step, setStep, goNext, goPrev }), [step, goNext, goPrev]);

  return (
    <KycWizardContext.Provider value={value}>
      <div className="kyc-wizard" data-kyc-step={step}>
        <Steps
          className="kyc-wizard__steps"
          value={step}
          onChange={id => setStep(id as KycStepId)}
          items={[...STEP_ITEMS]}
        />
        <div className="kyc-main-column">{children}</div>
      </div>
    </KycWizardContext.Provider>
  );
}
