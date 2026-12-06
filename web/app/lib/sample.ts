// A sample attachment for the playground, so the file filter can be shown without a file at hand.
// Written for the demo: one section matches the first example prompt, the others are off-topic.
export const SAMPLE_DOC_NAME = 'sample-team-notes.md';
export const SAMPLE_DOC = `# Team notes (sample document)

## Linked lists in our Python codebase
Our queue module uses a singly linked list. Each node has a value and a next pointer. To reverse a linked list in Python,
walk the list once and keep three references: previous, current and next. At each step point current.next to previous,
then move previous and current one node forward. The function runs in linear time and constant extra memory. Write unit
tests for an empty list, a list with one node and a list with several nodes. A recursive version is shorter but uses one
stack frame per node, so long lists can hit the Python recursion limit; prefer the iterative version in production code.
When you review a pull request that touches the queue, check that the head and tail pointers are both updated after a reversal,
and that the length counter stays correct. Benchmarks on a list of one million nodes show the iterative reversal finishing in
under a second on a laptop.

## Office lunch rota
Monday is pasta, Tuesday is couscous, Wednesday is salad, Thursday is grilled fish and Friday is pizza. Please add your
name to the sheet by Sunday evening so the kitchen can plan quantities and reduce food waste.

## Holiday calendar
The office is closed on public holidays. Submit leave requests two weeks in advance through the HR portal, and agree
cover with your team lead before booking travel.

## Coffee machine
The coffee machine on the second floor is descaled every Friday afternoon. If the red light blinks, empty the drip tray and
refill the water tank before you report a fault. Beans are ordered monthly from a local roaster; tell the office manager if
you would like a decaffeinated option or plant-based milk. Please rinse your mug and put it in the dishwasher, not the sink,
and run the dishwasher when it is full before you leave. Reusable cups are available in the cupboard above the machine for
visitors, and paper cups are kept only for events. The kettle in the kitchen is for tea; please do not use it for soup.

## Fire safety
Fire drills happen twice a year. When the alarm sounds, leave by the nearest stairway, do not use the lifts, and gather at the
assembly point in the car park across the street. Floor wardens wear yellow vests and will count everyone on their floor.
Do not go back inside until the wardens say the building is safe. Keep corridors and fire doors clear of boxes, bicycles and
chairs. Extinguishers are next to each stairway and in the kitchen; training sessions are announced by email each spring.

## Parking
Visitor parking is on level -1. Staff badges open the barrier on level -2. Bicycles go in the covered rack by the entrance.
`;
