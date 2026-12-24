/**
 * 新版後台的「家长」與「训练跟进」：列表＋詳情頁。看詳情時列表只是藏起來，回來篩選、頁碼、捲到哪裡都還在。
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { AdminErrorView } from '../adminView';
import type { OverviewTodoKey } from '../overview';
import TrainingPanel from '../panels/TrainingPanel';
import ParentPage from './ParentPage';
import ParentsListV2 from './ParentsListV2';
import type { useParentRoute } from './parentRoute';

export interface ParentTabProps {
  tab: 'parents' | 'training';
  route: ReturnType<typeof useParentRoute>;
  onError: (view: AdminErrorView) => void;
  canInvite: boolean;
  showSource: boolean;
  readOnly: boolean;
  serviceRelations: boolean;
  canRemoveRelation: boolean;
  showTraining: boolean;
  /** 「全部单位」才給（ADR-0025）。 */
  unitName?: (companyId: number | null) => string;
  unitNoun: string;
  show: OverviewTodoKey | null;
}

export default function ParentTab({ tab, route, onError, canInvite, showSource, readOnly, serviceRelations, canRemoveRelation, showTraining, unitName, unitNoun, show }: ParentTabProps) {
  const { parentId, part, openParent, openPart, closePart, closeParent, leave } = route;
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const listScroll = useRef(0);
  const open = useCallback((id: number) => {
    listScroll.current = window.scrollY;
    setNotice(null);
    openParent(id);
  }, [openParent]);
  const showing = parentId !== null;
  const wasShowing = useRef(showing);
  useLayoutEffect(() => {
    if (wasShowing.current === showing) return;
    wasShowing.current = showing;
    window.scrollTo(0, showing ? 0 : listScroll.current);
  }, [showing]);

  const gone = useCallback((text: string) => {
    setNotice(text);
    listScroll.current = 0;
    setRefreshKey(k => k + 1);
    leave();
  }, [leave]);

  return (
    <>
      <div hidden={showing}>
        {notice && <p role="status" className="mb-4 rounded-xl border border-brand-moss/40 bg-white px-4 py-3 text-xs text-brand-forest">{notice}</p>}
        {tab === 'parents' ? (
          <ParentsListV2 onError={onError} onOpenParent={open} refreshKey={refreshKey} canInvite={canInvite} showSource={showSource} readOnly={readOnly} serviceRelations={serviceRelations} showTraining={showTraining} unitName={unitName} unitNoun={unitNoun} show={show} />
        ) : (
          <TrainingPanel onError={onError} readOnly={readOnly} unitName={unitName} initialFilter={show === 'silent' || show === 'not_started' || show === 'expiring' ? show : undefined} serviceRelations={serviceRelations} canRemoveRelation={canRemoveRelation} refreshKey={refreshKey} onOpenParent={open} />
        )}
      </div>
      {parentId !== null && (
        <ParentPage
          key={parentId}
          id={parentId}
          part={part}
          onOpenPart={p => openPart(parentId, p)}
          onClosePart={() => closePart(parentId)}
          onBack={closeParent}
          onGone={gone}
          onDirty={() => setRefreshKey(k => k + 1)}
          onError={onError}
          readOnly={readOnly}
          serviceRelations={serviceRelations}
          canRemoveRelation={canRemoveRelation}
          showTraining={showTraining}
          unitName={unitName}
        />
      )}
    </>
  );
}
