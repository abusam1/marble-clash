import { marbleImg } from '../components/Avatar';
import type { Go } from '../App';

export function HelpPage({ go }: { go: Go }) {
  return (
    <div className="page narrow">
      <h2 className="title">How to play</h2>
      <div className="card stack">
        <p style={{ margin: 0 }}>
          The glowing row in the middle of your board is the <b>pitch line</b>. Line up <b>3, 4 or 5 marbles of the same colour</b> on it to clear them.
          New marbles keep dropping in — if a column overflows, you lose.
        </p>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>
          <li><b>Move a column</b> up or down: the whole column slides through its empty cells (even a single marble can be brought onto the line), and the end cell wraps around.</li>
          <li><b>Slide the pitch line</b> left or right (← →, or grab it and drag): it wraps from one side to the other.</li>
          <li>New marbles arrive alternately from the <b>top</b> and from the <b>bottom</b> of a column.</li>
          <li><b>Five in a line</b> drops 3 extra marbles on your opponent. Four in a line freezes one of theirs.</li>
          <li><b>Chains</b> (a match caused by falling marbles) score double and send stones.</li>
          <li>Your own attacks first <b>cancel</b> incoming attacks during their warning time.</li>
        </ul>
        <h3 style={{ marginBottom: 0 }}>Special marbles</h3>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>
          <li><b>Stone</b> – never matches and locks its column. Matches next to it, or in its column, crack and then break it.</li>
          <li><b>Bomb</b> – matches its colour and blasts the 3×3 area around it.</li>
          <li><b>Rainbow</b> – a wildcard that completes a line of any colour.</li>
          <li><b>Frozen</b> – locks its column and the pitch line until it thaws (5 s).</li>
          <li><b>Bonus</b> (gold star) – +500 points when matched.</li>
        </ul>
        <div className="row center">
          {[0, 1, 2, 3, 4].map((i) => <img key={i} src={marbleImg(i)} width={36} height={36} alt="" />)}
        </div>
        <button className="btn green" onClick={() => go({ name: 'practice' })}>Try it in Practice Mode</button>
      </div>
    </div>
  );
}
