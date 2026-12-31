// Shown on counter pages while the owner is looking at "All branches"
export default function NeedBranch({ what }: { what: string }) {
  return <div className="banner warn" role="alert">You are looking at <b>All branches</b>. Pick a branch in the top bar to {what}.</div>
}
