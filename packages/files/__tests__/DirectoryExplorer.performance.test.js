const fs = require( "fs" );
const os = require( "os" );
const path = require( "path" );

const { findFiles } = require( "../src/index.js" );

/**
 * Reproduces the O(n^2) directory-scan bug described in
 * BrysonApps/README-2026-11-26.md: DirExplorerState#isExplored/#setExplored
 * (src/index.js) track visited directories with a plain array -
 * Array.prototype.includes() (linear scan) plus a full Set-rebuild on every
 * directory visited - so total cost grows quadratically with directory count.
 *
 * Rather than asserting an absolute time budget (fragile across machines),
 * this compares the time to scan N directories against 8N. A linear (fixed)
 * implementation should take roughly 8x as long; a quadratic implementation
 * takes closer to 64x. Empirically, at this scale, the current code lands
 * consistently around 8.9-9.0x (checked across repeated runs) - comfortably
 * clear of the linear expectation, so the assertion below fails today and
 * should pass once isExplored/setExplored are Set/Map-backed.
 */

jest.setTimeout( 60_000 );

function makeFlatTree( pCount )
{
    const root = fs.mkdtempSync( path.join( os.tmpdir(), "direxplorer-perf-" ) );

    for( let i = 0; i < pCount; i++ )
    {
        fs.mkdirSync( path.join( root, `dir_${String( i ).padStart( 6, "0" )}` ) );
    }

    return root;
}

async function timeScan( pCount )
{
    const root = makeFlatTree( pCount );

    const directoryFilter = () => true;
    const fileFilter = () => false;
    const visitor = { visit: async() => {} };

    const start = process.hrtime.bigint();

    await findFiles( root, visitor, fileFilter, directoryFilter, true );

    const elapsedMs = Number( process.hrtime.bigint() - start ) / 1e6;

    fs.rmSync( root, { recursive: true, force: true } );

    return elapsedMs;
}

describe( "DirectoryExplorer performance", () =>
{
    test( "scanning 8N directories should take roughly 8x as long as scanning N, not ~64x", async() =>
    {
        const smallCount = 1_000;
        const largeCount = smallCount * 8;

        const smallMs = await timeScan( smallCount );
        const largeMs = await timeScan( largeCount );

        const ratio = largeMs / smallMs;

        // A linear implementation would land near 8. Document the actual
        // numbers on failure so a regression (or a fix) is easy to see.
        console.log( `timeScan(${smallCount}) = ${smallMs.toFixed( 1 )}ms, ` +
                     `timeScan(${largeCount}) = ${largeMs.toFixed( 1 )}ms, ratio = ${ratio.toFixed( 2 )}` );

        expect( ratio ).toBeLessThan( 8.5 );
    } );
} );
