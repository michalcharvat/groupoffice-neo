// Main-thread entry (Neo.php): one module graph, evaluated in this order, so DomEvents is patched
// before Main binds its handlers and before neo's delayed initRemote() expects Main to be there
import './DomEvents.mjs';
// the Gesture addon Main loads on demand is this patched module (same URL)
import './Gesture.mjs';
// what is painted above a modal dialog stays usable (before the first dialog opens)
import './ModalScope.mjs';
import '../../node_modules/neo.mjs/src/Main.mjs';
