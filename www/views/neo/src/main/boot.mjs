// Main-thread entry (Neo.php): one module graph, evaluated in this order, so DomEvents is patched
// before Main binds its handlers and before neo's delayed initRemote() expects Main to be there
import './DomEvents.mjs';
import '../../node_modules/neo.mjs/src/Main.mjs';
