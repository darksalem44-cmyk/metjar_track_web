import { entityDraft, entityInput, type EntityDraft } from '@/components/forms/entityDraft';
import type { BranchInput } from '@/lib/data/branches';
import type { Branch } from '@/lib/types';

/** نموذج الفرع: المشترك مع المتجر، ورمز الفرع وحالته. */
export interface BranchDraft extends EntityDraft {
  branchCode: string;
  isActive: boolean;
}

export function branchDraft(branch?: Branch): BranchDraft {
  return { ...entityDraft(branch), branchCode: branch?.branchCode ?? '', isActive: branch?.isActive ?? true };
}

export function branchInput(draft: BranchDraft, storeId: string, original?: Branch): BranchInput {
  return {
    ...entityInput(draft, original),
    storeId,
    branchCode: draft.branchCode.trim() || undefined,
    isActive: draft.isActive,
  };
}
