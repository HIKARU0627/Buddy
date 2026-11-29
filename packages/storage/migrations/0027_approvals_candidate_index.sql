-- 承認の行の候補 ID（approvals.candidate_id）の部分索引（ADR 0199 の U643 の暫定 (a)）。
--
-- 気づきの候補の読み取り（candidate.list・candidate.get）は、同じ読み取りの中で approvals.candidate_id が候補 ID に
-- 一致する承認の行を読み、結び付いた操作の ID を返す（ADR 0199）。0015 は列を足しただけで索引を作っていないので、
-- 頁ごとに approvals を走査していた。candidate_id を持つのは候補を起点にした方針による自動承認の行だけ（0015 の
-- trigger）で、ほかの承認の行は NULL なので、NULL でない行だけの部分索引にする。
-- 索引を足すだけで、表・列・trigger・既存の行は変えない（表の数も分類も変わらない）。
CREATE INDEX approvals_candidate ON approvals (candidate_id) WHERE candidate_id IS NOT NULL;
